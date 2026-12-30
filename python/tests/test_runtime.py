"""Runtime behaviour: modes, I/O, limits, serialization safety and the sandbox."""
import unittest

from helpers import run_program


class Modes(unittest.TestCase):
    def test_run_mode_emits_no_steps(self):
        r = run_program("print('hi')", mode="run")
        self.assertEqual(r.output, "hi\n")
        self.assertEqual(r.steps, [])
        self.assertEqual(r.done["status"], "ok")

    def test_syntax_error(self):
        r = run_program("x = (1,\nprint(x)\n", mode="run")
        self.assertEqual(r.done["status"], "syntax_error")
        self.assertEqual(r.errors[0]["kind"], "syntax")
        self.assertIsNotNone(r.errors[0]["line"])

    def test_check_mode(self):
        self.assertEqual(run_program("x = 1", mode="check").done["status"], "ok")
        self.assertEqual(run_program("def f(:\n", mode="check").done["status"], "syntax_error")

    def test_stderr_and_exit(self):
        r = run_program("import sys\nprint('e', file=sys.stderr)\nsys.exit(3)", mode="run")
        self.assertEqual("".join(m["s"] for m in r.by_type("err")), "e\n")
        self.assertEqual(r.done["status"], "exit")
        self.assertEqual(r.done["exitCode"], 3)


class InputOutput(unittest.TestCase):
    def test_input(self):
        r = run_program("name = input('Name? ')\nprint('Hello', name)", mode="run", stdin_lines=["Ada"])
        self.assertEqual(len(r.by_type("input_request")), 1)
        self.assertEqual(r.output, "Name? Hello Ada\n")

    def test_input_eof(self):
        r = run_program("input()", mode="run")
        self.assertEqual(r.errors[0]["type"], "EOFError")

    def test_output_limit(self):
        r = run_program("for i in range(10000):\n    print('x' * 50)", mode="run", limits={"maxOutputChars": 1000})
        self.assertLessEqual(len(r.output), 1000)
        self.assertEqual(r.by_type("truncated")[0]["what"], "output")

    def test_output_order_relative_to_steps(self):
        r = run_program("print(1)\nprint(2)\n")
        outs = [s["out"] for s in r.steps]
        self.assertEqual(outs, sorted(outs))
        self.assertEqual(r.steps[-1]["out"], 4)


class Limits(unittest.TestCase):
    def test_step_limit_truncates_but_program_finishes(self):
        r = run_program("total = 0\nfor i in range(1000):\n    total += i\nprint(total)", limits={"maxSteps": 50})
        self.assertEqual(len(r.steps), 50)
        self.assertEqual(r.by_type("truncated")[0]["what"], "steps")
        self.assertEqual(r.output, "499500\n")
        self.assertTrue(r.done["traceTruncated"])

    def test_memory_limit(self):
        r = run_program("x = bytearray(400 * 1024 * 1024)", mode="run", limits={"memoryMb": 128})
        self.assertEqual(r.errors[0]["type"], "MemoryError")

    def test_recursion_error_is_reported(self):
        r = run_program("def f(n):\n    return f(n + 1)\nf(0)", mode="run")
        self.assertEqual(r.errors[0]["type"], "RecursionError")


class Serialization(unittest.TestCase):
    def test_circular_reference(self):
        r = run_program("a = [1]\na.append(a)\nd = {}\nd['self'] = d\n")
        last = len(r.steps) - 1
        g, heap = r.globals_at(last), r.heap_at(last)
        lst = heap[g["a"]["id"]]
        self.assertEqual(lst["items"][1], {"t": "ref", "id": g["a"]["id"]})

    def test_large_collection_is_capped(self):
        r = run_program("x = list(range(10000))\n", limits={"maxItems": 20})
        last = len(r.steps) - 1
        obj = r.heap_at(last)[r.globals_at(last)["x"]["id"]]
        self.assertEqual(len(obj["items"]), 20)
        self.assertEqual(obj["len"], 10000)
        self.assertTrue(obj["cut"])

    def test_deep_nesting_is_elided(self):
        r = run_program("x = []\ny = x\nfor _ in range(30):\n    y.append([])\n    y = y[0]\n", limits={"maxDepth": 5})
        last = len(r.steps) - 1
        kinds = {o["k"] for o in r.heap_at(last).values()}
        self.assertIn("elided", kinds)

    def test_user_code_is_not_invoked_during_serialization(self):
        code = ("calls = []\n"
                "class Trap:\n"
                "    def __repr__(self):\n        calls.append('repr'); return 'T'\n"
                "    def __getattribute__(self, name):\n        calls.append(name); return object.__getattribute__(self, name)\n"
                "    @property\n    def p(self):\n        calls.append('p'); return 1\n"
                "t = Trap()\n"
                "x = 1\n"
                "print(len(calls))\n")
        r = run_program(code)
        self.assertEqual(r.output, "0\n")
        last = len(r.steps) - 1
        self.assertEqual(r.heap_at(last)[r.globals_at(last)["t"]["id"]]["k"], "instance")

    def test_instances_and_classes(self):
        code = "class P:\n    def __init__(self, x):\n        self.x = x\np = P(5)\n"
        r = run_program(code)
        last = len(r.steps) - 1
        heap, g = r.heap_at(last), r.globals_at(last)
        self.assertEqual(heap[g["p"]["id"]]["attrs"], [["x", {"t": "int", "v": 5}]])
        self.assertEqual(heap[g["P"]["id"]]["k"], "class")

    def test_heap_is_incremental(self):
        r = run_program("a = [1, 2]\nx = 1\ny = 2\nz = 3\n")
        list_steps = [s for s in r.steps if any(o.get("k") == "list" for o in s["heap"].values())]
        self.assertEqual(len(list_steps), 1)  # emitted once, not on every step

    def test_special_values(self):
        r = run_program("a = float('nan')\nb = 2 ** 100\nc = 1j\nd = None\ne = (1, 'x')\nf = {1, 2}\n")
        g = r.globals_at(len(r.steps) - 1)
        self.assertTrue(g["a"]["special"])
        self.assertEqual(g["b"]["v"], str(2 ** 100))
        self.assertEqual(g["c"]["t"], "complex")
        self.assertEqual(g["d"]["t"], "none")


class Sandbox(unittest.TestCase):
    def assertBlocked(self, code):
        r = run_program(code, mode="run")
        self.assertTrue(r.errors, "expected a sandbox error, got %r" % r.messages)
        self.assertTrue(r.errors[0]["sandbox"], r.errors[0])

    def test_no_subprocess(self):
        self.assertBlocked("import subprocess\nsubprocess.run(['cmd', '/c', 'echo hi'])")

    def test_no_os_system(self):
        self.assertBlocked("import os\nos.system('echo hi')")

    def test_no_network(self):
        self.assertBlocked("import socket\nsocket.create_connection(('example.com', 80), timeout=2)")

    def test_no_ctypes(self):
        self.assertBlocked("import ctypes\nctypes.CDLL('kernel32')")

    def test_no_write_outside_sandbox(self):
        self.assertBlocked("open(r'C:\\\\Windows\\\\Temp\\\\pyvisual_escape.txt', 'w').write('x')")

    def test_no_read_of_user_files(self):
        import os
        target = os.path.join(os.path.expanduser("~"), "NTUSER.DAT")
        self.assertBlocked("open(%r, 'rb')" % target)

    def test_write_inside_sandbox_allowed(self):
        r = run_program("open('notes.txt', 'w').write('hi')\nprint(open('notes.txt').read())", mode="run")
        self.assertEqual(r.output, "hi\n")

    def test_stdlib_imports_still_work(self):
        r = run_program("import json, collections, math, random, itertools, dataclasses\nprint(math.sqrt(16))", mode="run")
        self.assertEqual(r.output, "4.0\n")

    def test_sandbox_features_reported(self):
        r = run_program("pass", mode="run")
        applied = r.by_type("ready")[0]["sandbox"]["applied"]
        self.assertIn("audit-hook", applied)


if __name__ == "__main__":
    unittest.main()

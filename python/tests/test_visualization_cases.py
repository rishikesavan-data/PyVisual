"""The ten representative programs from the PyVisual specification (section 11)."""
import unittest

from helpers import run_program


def lines(result):
    return [s["line"] for s in result.steps if s["ev"] == "line"]


def val(enc):
    return enc.get("v") if enc else None


class VisualizationCases(unittest.TestCase):
    def test_01_variables(self):
        r = run_program("a = 10\nb = 20\nc = a + b\nprint(c)\n")
        self.assertEqual(r.output, "30\n")
        self.assertEqual(lines(r), [1, 2, 3, 4])
        g = r.globals_at(len(r.steps) - 1)
        self.assertEqual((val(g["a"]), val(g["b"]), val(g["c"])), (10, 20, 30))
        # a does not exist before line 1 executes; it exists at the step for line 2.
        self.assertNotIn("a", r.globals_at(0))
        self.assertIn("a", r.globals_at(1))

    def test_02_for_loop(self):
        r = run_program("for i in range(5):\n    print(i)\n")
        self.assertEqual(r.output, "0\n1\n2\n3\n4\n")
        body = [s for s in r.steps if s["ev"] == "line" and s["line"] == 2]
        self.assertEqual([val(dict(s["stack"][0]["locals"])["i"]) for s in body], [0, 1, 2, 3, 4])
        iters = [s["loops"][0]["iter"] for s in body]
        self.assertEqual(iters, [1, 2, 3, 4, 5])
        self.assertEqual(r.by_type("meta")[0]["loops"][0]["kind"], "for")

    def test_03_nested_loops(self):
        r = run_program("for i in range(3):\n    for j in range(2):\n        print(i, j)\n")
        self.assertEqual(r.output.splitlines(), ["0 0", "0 1", "1 0", "1 1", "2 0", "2 1"])
        inner = [s for s in r.steps if s["ev"] == "line" and s["line"] == 3]
        self.assertEqual(len(inner), 6)
        pairs = [(s["loops"][0]["iter"], s["loops"][1]["iter"]) for s in inner]
        self.assertEqual(pairs, [(1, 1), (1, 2), (2, 1), (2, 2), (3, 1), (3, 2)])
        # each outer iteration starts a new inner-loop activation
        self.assertEqual(len({s["loops"][1]["act"] for s in inner}), 3)

    def test_04_lists(self):
        r = run_program("numbers = [10, 20, 30]\nnumbers.append(40)\nnumbers[0] = 100\nnumbers.pop()\n")
        states = []
        for idx, s in enumerate(r.steps):
            g = r.globals_at(idx)
            if "numbers" in g:
                obj = r.heap_at(idx)[g["numbers"]["id"]]
                states.append([val(x) for x in obj["items"]])
        self.assertEqual(states[0], [10, 20, 30])
        self.assertIn([10, 20, 30, 40], states)
        self.assertIn([100, 20, 30, 40], states)
        self.assertEqual(states[-1], [100, 20, 30])

    def test_05_dictionaries(self):
        code = 'student = {\n    "name": "Rishi",\n    "age": 22\n}\n\nstudent["age"] = 23\nstudent["course"] = "Python"\n'
        r = run_program(code)
        last = len(r.steps) - 1
        obj = r.heap_at(last)[r.globals_at(last)["student"]["id"]]
        self.assertEqual(obj["k"], "dict")
        self.assertEqual({val(k): val(v) for k, v in obj["entries"]}, {"name": "Rishi", "age": 23, "course": "Python"})

    def test_06_functions(self):
        code = "def add(a, b):\n    result = a + b\n    return result\n\nanswer = add(10, 20)\nprint(answer)\n"
        r = run_program(code)
        self.assertEqual(r.output, "30\n")
        call = next(s for s in r.steps if s["ev"] == "call")
        self.assertEqual(call["fn"], "add")
        self.assertEqual(call["depth"], 2)
        self.assertEqual({k: val(v) for k, v in call["stack"][-1]["locals"]}, {"a": 10, "b": 20})
        ret = next(s for s in r.steps if s["ev"] == "return" and s["fn"] == "add")
        self.assertEqual(val(ret["ret"]), 30)
        self.assertEqual(val(dict(ret["stack"][-1]["locals"])["result"]), 30)
        g = r.globals_at(len(r.steps) - 1)
        self.assertEqual(r.heap_at(0)[g["add"]["id"]]["k"], "function") if "add" in r.globals_at(0) else None
        self.assertEqual(val(g["answer"]), 30)

    def test_07_recursion(self):
        code = ("def factorial(n):\n    if n == 1:\n        return 1\n\n    return n * factorial(n - 1)\n\n"
                "print(factorial(4))\n")
        r = run_program(code)
        self.assertEqual(r.output, "24\n")
        calls = [s for s in r.steps if s["ev"] == "call"]
        self.assertEqual([val(dict(s["stack"][-1]["locals"])["n"]) for s in calls], [4, 3, 2, 1])
        self.assertEqual(max(s["depth"] for s in r.steps), 5)
        rets = [val(s["ret"]) for s in r.steps if s["ev"] == "return" and s["fn"] == "factorial"]
        self.assertEqual(rets, [1, 2, 6, 24])

    def test_08_while_loop(self):
        r = run_program("count = 0\n\nwhile count < 4:\n    count += 1\n\nprint(count)\n")
        self.assertEqual(r.output, "4\n")
        header_hits = [s for s in r.steps if s["ev"] == "line" and s["line"] == 3]
        self.assertEqual(len(header_hits), 5)  # 4 true checks + final false check
        body = [s for s in r.steps if s["ev"] == "line" and s["line"] == 4]
        self.assertEqual([s["loops"][0]["iter"] for s in body], [1, 2, 3, 4])
        self.assertEqual(r.by_type("meta")[0]["loops"][0]["cond"], "count < 4")
        last_print = next(s for s in r.steps if s["line"] == 6)
        self.assertEqual(last_print["loops"], [])  # loop terminated

    def test_09_exceptions(self):
        r = run_program("a = 10\nb = 0\n\nresult = a / b\nprint(result)\n")
        self.assertEqual(r.done["status"], "exception")
        err = r.errors[0]
        self.assertEqual(err["type"], "ZeroDivisionError")
        self.assertEqual(err["line"], 4)
        self.assertIn("division by zero", err["msg"])
        self.assertEqual(err["traceback"][-1]["text"], "result = a / b")
        self.assertTrue(any(s["ev"] == "exception" and s["line"] == 4 for s in r.steps))
        self.assertEqual(r.output, "")

    def test_10_mutable_references(self):
        r = run_program("a = [1, 2, 3]\nb = a\n\nb.append(4)\n\nprint(a)\nprint(b)\n")
        self.assertEqual(r.output, "[1, 2, 3, 4]\n[1, 2, 3, 4]\n")
        last = len(r.steps) - 1
        g = r.globals_at(last)
        self.assertEqual(g["a"]["t"], "ref")
        self.assertEqual(g["a"]["id"], g["b"]["id"])  # same object, not copies
        self.assertEqual([val(x) for x in r.heap_at(last)[g["a"]["id"]]["items"]], [1, 2, 3, 4])


if __name__ == "__main__":
    unittest.main()

"""Test helpers: run the PyVisual runtime exactly like Electron does."""
import json
import os
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LAUNCHER = os.path.join(ROOT, "launch.py")


def run_program(code, mode="trace", limits=None, stdin_lines=(), timeout=30, python=None):
    config = {"code": code, "mode": mode, "limits": limits or {}}
    payload = json.dumps(config) + "\n" + "".join(line + "\n" for line in stdin_lines)
    with tempfile.TemporaryDirectory(prefix="pyvisual-test-") as cwd:
        env = {"SYSTEMROOT": os.environ.get("SYSTEMROOT", ""), "PYTHONIOENCODING": "utf-8"}
        proc = subprocess.run([python or os.environ.get("PYVISUAL_TEST_PYTHON") or sys.executable, "-I", "-B", "-X", "utf8", "-u", LAUNCHER],
                              input=payload.encode("utf-8"), capture_output=True, cwd=cwd, env=env,
                              timeout=timeout)
    messages = []
    for line in proc.stdout.decode("utf-8").splitlines():
        if line.strip():
            messages.append(json.loads(line))
    return Result(messages, proc.returncode, proc.stderr.decode("utf-8", "replace"))


class Result:
    def __init__(self, messages, returncode, stderr):
        self.messages = messages
        self.returncode = returncode
        self.stderr = stderr
        self.steps = [m for m in messages if m["t"] == "step"]
        self.output = "".join(m["s"] for m in messages if m["t"] == "out")
        self.errors = [m for m in messages if m["t"] == "error"]
        self.done = next((m for m in messages if m["t"] == "done"), None)
        self.heap = {}

    def by_type(self, t):
        return [m for m in self.messages if m["t"] == t]

    def heap_at(self, index):
        """Reconstruct the heap at step ``index`` from incremental changes."""
        heap = {}
        for step in self.steps[: index + 1]:
            heap.update(step["heap"])
        return {oid: heap[oid] for oid in self.steps[index]["objs"]}

    def top_locals(self, index):
        frame = self.steps[index]["stack"][-1]
        return dict((name, val) for name, val in frame["locals"])

    def globals_at(self, index):
        frame = self.steps[index]["stack"][0]
        return dict((name, val) for name, val in frame["locals"])

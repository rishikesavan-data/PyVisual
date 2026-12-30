"""Generate real-trace fixtures for the TypeScript unit tests (tests/unit/fixtures)."""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from helpers import run_program  # noqa: E402

OUT = os.path.join(os.path.dirname(__file__), "..", "..", "tests", "unit", "fixtures")

PROGRAMS = {
    "recursion": "def factorial(n):\n    if n == 1:\n        return 1\n\n    return n * factorial(n - 1)\n\nprint(factorial(4))\n",
    "nested_loops": "for i in range(3):\n    for j in range(2):\n        print(i, j)\n",
    "while_loop": "count = 0\n\nwhile count < 4:\n    count += 1\n\nprint(count)\n",
    "references": "a = [1, 2, 3]\nb = a\n\nb.append(4)\n\nprint(a)\nprint(b)\n",
    "functions": "def add(a, b):\n    result = a + b\n    return result\n\nanswer = add(10, 20)\nprint(answer)\n",
    "exception": "a = 10\nb = 0\n\nresult = a / b\nprint(result)\n",
    "del_var": "x = 1\ny = 2\ndel x\nz = 3\n",
}

if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    for name, code in PROGRAMS.items():
        result = run_program(code)
        for message in result.messages:
            if "executable" in message:
                # Keep the local user name and install path out of committed fixtures.
                message["executable"] = "C:\\Python313\\python.exe"
        with open(os.path.join(OUT, name + ".json"), "w", encoding="utf-8") as fh:
            json.dump({"code": code, "messages": result.messages}, fh, indent=0)
        print(name, len(result.steps), "steps")

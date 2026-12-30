"""Static source analysis and per-step snapshot construction.

``analyze_source`` extracts loop and statement metadata from the AST (no code
is executed). ``SnapshotBuilder`` turns live frames into protocol step records
using the :class:`Serializer`.
"""
import ast


def analyze_source(source):
    """Return loop descriptors and per-line statement kinds for ``source``."""
    tree = ast.parse(source)
    loops = []
    line_kinds = {}

    def mark(line, kind):
        line_kinds.setdefault(str(line), [])
        if kind not in line_kinds[str(line)]:
            line_kinds[str(line)].append(kind)

    for node in ast.walk(tree):
        if isinstance(node, (ast.For, ast.AsyncFor)):
            body_start = node.body[0].lineno if node.body else node.lineno
            loops.append({
                "line": node.lineno,
                "end": node.end_lineno,
                "bodyStart": body_start,
                "kind": "for",
                "target": _segment(source, node.target),
                "iter": _segment(source, node.iter),
            })
            mark(node.lineno, "loop")
        elif isinstance(node, ast.While):
            body_start = node.body[0].lineno if node.body else node.lineno
            loops.append({
                "line": node.lineno,
                "end": node.end_lineno,
                "bodyStart": body_start,
                "kind": "while",
                "cond": _segment(source, node.test),
            })
            mark(node.lineno, "loop")
        elif isinstance(node, ast.Break):
            mark(node.lineno, "break")
        elif isinstance(node, ast.Continue):
            mark(node.lineno, "continue")
        elif isinstance(node, ast.Return):
            mark(node.lineno, "return")
        elif isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            mark(node.lineno, "def")
        elif isinstance(node, ast.ClassDef):
            mark(node.lineno, "class")
        elif isinstance(node, ast.If):
            mark(node.lineno, "if")

    loops.sort(key=lambda lp: lp["line"])
    return {"lines": len(source.splitlines()), "loops": loops, "lineKinds": line_kinds}


def _segment(source, node):
    try:
        text = ast.get_source_segment(source, node)
        if text is None:
            text = ast.unparse(node)
    except Exception:
        text = "?"
    text = " ".join(text.split())
    return text if len(text) <= 120 else text[:117] + "..."


class LoopTracker:
    """Counts loop iterations per frame from the observed sequence of line events.

    A loop header line is hit once per iteration *and* once more when the loop
    finishes. An iteration is counted when a header hit is followed by a line
    inside the loop body; a loop is retired when execution leaves its line range.
    """

    def __init__(self, loops):
        self._by_line = {lp["line"]: lp for lp in loops}
        self._state = {}  # frame uid -> {header line: {"iter", "pending", "act"}}
        self._activations = 0

    def on_line(self, fid, line):
        state = self._state.setdefault(fid, {})
        for header in list(state):
            lp = self._by_line[header]
            if not lp["line"] <= line <= lp["end"]:
                del state[header]
        for header, st in state.items():
            lp = self._by_line[header]
            if st["pending"] and lp["line"] < line <= lp["end"]:
                st["iter"] += 1
                st["pending"] = False
        lp = self._by_line.get(line)
        if lp is not None:
            st = state.get(line)
            if st is None:
                self._activations += 1
                state[line] = {"iter": 0, "pending": True, "act": self._activations}
            else:
                st["pending"] = True

    def drop_frame(self, fid):
        self._state.pop(fid, None)

    def active(self, fid):
        out = []
        for header, st in sorted(self._state.get(fid, {}).items()):
            lp = self._by_line[header]
            out.append({"line": header, "kind": lp["kind"], "iter": st["iter"], "act": st["act"],
                        "atHeader": st["pending"]})
        return out


def is_hidden_name(name):
    return name.startswith("__") and name.endswith("__")

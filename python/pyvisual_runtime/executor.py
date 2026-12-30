"""PyVisual executor: runs one program per process and streams protocol messages.

Modes
-----
* ``run``   - execute normally, stream stdout/stderr, support ``input()``.
* ``trace`` - execute under :class:`Tracer`, additionally streaming ``step`` events.
* ``check`` - compile only and report syntax errors (used for live diagnostics).
"""
import builtins
import io
import json
import linecache
import os
import sys
import time
import traceback

from . import sandbox
from .protocol import Channel
from .serializer import Limits, Serializer
from .snapshots import analyze_source
from .tracer import Tracer, _safe_message

FILENAME = "main.py"


class ProgramOutput(io.TextIOBase):
    """Replacement for sys.stdout / sys.stderr that forwards text as protocol messages."""

    def __init__(self, channel, kind, shared):
        self._channel = channel
        self._kind = kind
        self._shared = shared  # {"chars", "limit", "truncated", "buffers"}
        self._buffer = []
        self._size = 0
        shared["buffers"].append(self)

    def writable(self):
        return True

    @property
    def encoding(self):
        return "utf-8"

    def write(self, s):
        if not isinstance(s, str):
            raise TypeError("write() argument must be str, not %s" % type(s).__name__)
        shared = self._shared
        if shared["truncated"]:
            return len(s)
        remaining = shared["limit"] - shared["chars"]
        text = s
        if len(text) > remaining:
            text = text[:max(0, remaining)]
            shared["truncated"] = True
        shared["chars"] += len(text)
        if text:
            self._buffer.append(text)
            self._size += len(text)
        if shared["truncated"]:
            self.flush()
            self._channel.emit({"t": "truncated", "what": "output", "limit": shared["limit"]})
        elif self._size >= 4096 or "\n" in text:
            self.flush()
        return len(s)

    def flush(self):
        if self._buffer:
            data = "".join(self._buffer)
            self._buffer = []
            self._size = 0
            self._channel.emit({"t": self._kind, "s": data})

    def isatty(self):
        return False


class ProgramInput(io.TextIOBase):
    """sys.stdin replacement: every read requests a line from the PyVisual console."""

    def __init__(self, channel, raw_stdin, flush_all):
        self._channel = channel
        self._raw = raw_stdin
        self._flush_all = flush_all

    def readable(self):
        return True

    def readline(self, size=-1):
        self._flush_all()
        self._channel.emit({"t": "input_request", "prompt": ""})
        line = self._raw.readline()
        if not line:
            return ""
        text = line.decode("utf-8", "replace").rstrip("\r\n") + "\n"
        return text

    def read(self, size=-1):
        return self.readline()


def _format_traceback(exc):
    frames = []
    for fs in traceback.extract_tb(exc.__traceback__):
        if fs.filename == FILENAME:
            frames.append({"line": fs.lineno, "fn": fs.name, "text": (fs.line or "").strip()})
    return frames


def main(runtime_dir):
    raw_stdout = sys.stdout.buffer
    raw_stdin = sys.stdin.buffer
    channel = Channel(raw_stdout)

    try:
        config = json.loads(raw_stdin.readline().decode("utf-8"))
    except Exception as exc:
        channel.emit({"t": "error", "kind": "internal", "type": "ConfigError", "msg": str(exc), "traceback": []})
        return 2

    mode = config.get("mode", "run")
    code = config.get("code", "")
    limits = config.get("limits", {})

    # Remove the runtime package directory from sys.path before user code runs.
    if sys.path and sys.path[0] == runtime_dir:
        sys.path.pop(0)

    report = {"applied": [], "warnings": []}
    policy = None
    if mode != "check":
        report = sandbox.apply(
            sandbox_dir=os.getcwd(), runtime_dir=runtime_dir,
            memory_mb=limits.get("memoryMb", 512), cpu_seconds=limits.get("cpuSeconds"))
        policy = report.pop("policy", None)

    channel.emit({"t": "ready", "python": sys.version.split()[0], "executable": sys.executable,
                  "sandbox": report})

    try:
        code_obj = compile(code, FILENAME, "exec", dont_inherit=True)
    except (SyntaxError, ValueError) as exc:
        err = {"t": "error", "kind": "syntax", "type": type(exc).__name__, "msg": getattr(exc, "msg", str(exc)),
               "line": getattr(exc, "lineno", None), "col": getattr(exc, "offset", None),
               "endLine": getattr(exc, "end_lineno", None), "endCol": getattr(exc, "end_offset", None),
               "text": (getattr(exc, "text", None) or "").rstrip("\n"), "traceback": []}
        channel.emit(err)
        channel.emit({"t": "done", "status": "syntax_error", "duration": 0, "steps": 0})
        return 0

    if mode == "check":
        channel.emit({"t": "done", "status": "ok", "duration": 0, "steps": 0})
        return 0

    meta = analyze_source(code)
    channel.emit(dict(meta, t="meta"))

    shared = {"chars": 0, "limit": int(limits.get("maxOutputChars", 200_000)), "truncated": False, "buffers": []}
    out = ProgramOutput(channel, "out", shared)
    err = ProgramOutput(channel, "err", shared)

    def flush_all():
        for buf in shared["buffers"]:
            buf.flush()

    stdin = ProgramInput(channel, raw_stdin, flush_all)

    def pv_input(prompt=""):
        if prompt:
            out.write(str(prompt))
        flush_all()
        channel.emit({"t": "input_request", "prompt": str(prompt)})
        line = raw_stdin.readline()
        if not line:
            raise EOFError("EOF when reading a line")
        return line.decode("utf-8", "replace").rstrip("\r\n")

    sys.stdout, sys.stderr, sys.stdin = out, err, stdin
    builtins.input = pv_input
    linecache.cache[FILENAME] = (len(code), None, code.splitlines(True), FILENAME)
    sys.setrecursionlimit(int(limits.get("recursionLimit", 1000)))

    user_globals = {"__name__": "__main__", "__builtins__": builtins, "__file__": FILENAME,
                    "__doc__": None, "__package__": None, "__spec__": None}

    tracer = None
    if mode == "trace":
        serializer = Serializer(Limits(
            max_depth=limits.get("maxDepth", 8), max_items=limits.get("maxItems", 60),
            max_str=limits.get("maxStr", 300), max_objects=limits.get("maxObjects", 400)))
        tracer = Tracer(FILENAME, channel, serializer, meta["loops"], limits.get("maxSteps", 5000),
                        lambda: shared["chars"], flush_all)

    status, exit_code = "ok", None
    if policy is not None:
        policy.enabled = True
    start = time.perf_counter()
    try:
        if tracer is not None:
            sys.settrace(tracer.global_trace)
        exec(code_obj, user_globals)
    except SystemExit as exc:
        status = "exit"
        exit_code = exc.code if isinstance(exc.code, int) or exc.code is None else 1
        if exc.code not in (None, 0) and not isinstance(exc.code, int):
            err.write(str(exc.code) + "\n")
    except BaseException as exc:  # noqa: B902 - report every user exception, incl. KeyboardInterrupt
        if tracer is not None:
            tracer.stop()
        duration = time.perf_counter() - start
        status = "memory_error" if isinstance(exc, MemoryError) else "exception"
        if policy is not None:
            policy.enabled = False
        tb = _format_traceback(exc)
        flush_all()
        channel.emit({"t": "error", "kind": "runtime", "type": type(exc).__name__, "msg": _safe_message(exc),
                      "line": tb[-1]["line"] if tb else None, "traceback": tb,
                      "sandbox": isinstance(exc, sandbox.SandboxViolation)})
        channel.emit({"t": "done", "status": status, "duration": duration,
                      "steps": tracer.steps if tracer else 0, "traceTruncated": bool(tracer and tracer.truncated)})
        return 0
    finally:
        sys.settrace(None)
    duration = time.perf_counter() - start
    if policy is not None:
        policy.enabled = False
    flush_all()
    channel.emit({"t": "done", "status": status, "duration": duration, "exitCode": exit_code,
                  "steps": tracer.steps if tracer else 0, "traceTruncated": bool(tracer and tracer.truncated)})
    return 0

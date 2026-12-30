"""Execution tracer built on ``sys.settrace``.

Only frames whose code object belongs to the user's program (``filename``) are
traced; library and runtime frames are skipped entirely. Each traced event
produces one ``step`` message describing the user-visible call stack, the
variables of every user frame and the heap objects reachable from them.
"""
import sys

from .snapshots import LoopTracker, is_hidden_name


class StepLimitReached(Exception):
    pass


class Tracer:
    def __init__(self, filename, channel, serializer, loops, max_steps, output_counter, flush_output):
        self.filename = filename
        self.channel = channel
        self.serializer = serializer
        self.loop_tracker = LoopTracker(loops)
        self.max_steps = max(1, int(max_steps))
        self.output_counter = output_counter  # callable -> chars of program output so far
        self.flush_output = flush_output
        self.steps = 0
        self.truncated = False
        self.internal_errors = 0
        self._stack = []  # [(frame, uid)] user frames, bottom -> top
        self._next_uid = 0

    # -- sys.settrace entry points -------------------------------------------
    def global_trace(self, frame, event, arg):
        if self.truncated or frame.f_code.co_filename != self.filename:
            return None
        if event == "call":
            self._next_uid += 1
            self._stack.append((frame, self._next_uid))
            if frame.f_code.co_name != "<module>":  # the module "call" carries no line yet
                self._record(frame, "call", None)
            return self.local_trace if not self.truncated else None
        return None

    def local_trace(self, frame, event, arg):
        if self.truncated:
            return None
        if event == "line":
            uid = self._uid(frame)
            if uid is not None:
                self.loop_tracker.on_line(uid, frame.f_lineno)
            self._record(frame, "line", None)
        elif event == "return":
            self._record(frame, "return", arg)
            uid = self._uid(frame)
            if self._stack and self._stack[-1][0] is frame:
                self._stack.pop()
            if uid is not None:
                self.loop_tracker.drop_frame(uid)
        elif event == "exception":
            self._record(frame, "exception", arg)
        return self.local_trace if not self.truncated else None

    def stop(self):
        sys.settrace(None)
        for frame, _ in self._stack:
            try:
                frame.f_trace = None
            except Exception:
                pass

    # -- helpers ---------------------------------------------------------------
    def _uid(self, frame):
        for f, uid in reversed(self._stack):
            if f is frame:
                return uid
        return None

    def _record(self, frame, event, arg):
        if self.steps >= self.max_steps:
            self.truncated = True
            self.stop()
            self.channel.emit({"t": "truncated", "what": "steps", "limit": self.max_steps})
            return
        try:
            self.flush_output()
            step = self._build_step(frame, event, arg)
        except Exception as exc:  # the tracer must never break the user's program
            self.internal_errors += 1
            step = {"t": "step", "i": self.steps, "ev": event, "line": frame.f_lineno,
                    "fn": frame.f_code.co_name, "depth": len(self._stack), "stack": [], "objs": [],
                    "heap": {}, "out": self.output_counter(), "loops": [],
                    "serr": "%s: %s" % (type(exc).__name__, exc)}
        self.channel.emit(step)
        self.steps += 1

    def _build_step(self, frame, event, arg):
        ser = self.serializer
        ser.begin()
        stack = []
        for f, uid in self._stack:
            is_module = f.f_code.co_name == "<module>"
            local_vars = []
            # Module frames expose globals; function frames their locals.
            namespace = f.f_globals if is_module else f.f_locals
            for name, value in list(namespace.items()):
                if type(name) is not str or is_hidden_name(name):
                    continue
                local_vars.append([name, ser.value(value)])
            stack.append({"fid": uid, "fn": "<module>" if is_module else f.f_code.co_qualname
                          if hasattr(f.f_code, "co_qualname") else f.f_code.co_name,
                          "line": f.f_lineno, "module": is_module, "locals": local_vars})
        step = {"t": "step", "i": self.steps, "ev": event, "line": frame.f_lineno,
                "fn": frame.f_code.co_name, "depth": len(self._stack)}
        if event == "return":
            step["ret"] = ser.value(arg)
        elif event == "exception" and isinstance(arg, tuple) and len(arg) >= 2:
            exc_type, exc_value = arg[0], arg[1]
            step["exc"] = {"type": getattr(exc_type, "__name__", "Exception"),
                           "msg": _safe_message(exc_value)}
        objs, changed = ser.finish()
        top_uid = self._stack[-1][1] if self._stack else None
        step.update({"stack": stack, "objs": objs, "heap": changed, "out": self.output_counter(),
                     "loops": self.loop_tracker.active(top_uid) if top_uid is not None else []})
        return step


def _safe_message(exc_value):
    """Exception message without invoking user-defined ``__str__``."""
    if exc_value is None:
        return ""
    cls = type(exc_value)
    try:
        if type.__dict__["__module__"].__get__(cls) == "builtins":
            return cls.__str__(exc_value)  # builtin exception: C implementation, no user code
        if cls.__str__ is BaseException.__str__:
            return BaseException.__str__(exc_value)
    except Exception:
        return ""
    args = getattr(exc_value, "args", ())
    if type(args) is tuple and args and type(args[0]) is str:
        return args[0]
    return "<%s>" % type(exc_value).__name__

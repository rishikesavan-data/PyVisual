"""Structured JSON-lines protocol between the Python runtime and Electron.

Every message is a single line of UTF-8 JSON with a ``t`` (type) field.

Messages produced by the runtime:

  ready          {python, executable, sandbox}
  meta           {lines, loops, lineKinds}
  out / err      {s}                       program stdout / stderr text
  step           {i, ev, line, fn, depth, stack, objs, heap, out, loops, ret?, exc?}
  input_request  {prompt}
  truncated      {what, limit}
  error          {kind, type, msg, line, col?, traceback}
  done           {status, duration, steps, exitCode?}

Messages consumed by the runtime (stdin): the first line is the JSON run
configuration, every following line is raw text answering ``input()``.
"""
import json
import threading


class Channel:
    """Writes protocol messages to the original (binary) stdout."""

    def __init__(self, binary_stream):
        self._stream = binary_stream
        self._lock = threading.Lock()

    def emit(self, message):
        try:
            data = json.dumps(message, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
        except (TypeError, ValueError) as exc:  # never let a bad payload crash the run
            data = json.dumps({"t": "internal_error", "msg": "unserialisable message: %s" % exc})
        payload = (data + "\n").encode("utf-8", "replace")
        with self._lock:
            self._stream.write(payload)
            self._stream.flush()

"""Safe serialization of Python values for visualization.

Design rules
------------
* Never call user-defined code. Values are inspected with exact-type checks and
  base-class C methods (``list.__len__``, ``dict.items`` ...), instance
  attributes are read with ``object.__getattribute__(obj, "__dict__")`` and
  ``repr`` is only used for a fixed allow-list of builtin types whose repr
  cannot execute user code.
* Immutable scalars (None, bool, int, float, complex, str) are encoded inline.
  Everything else becomes a heap object referenced by its ``id()``, which
  mirrors Python's object/reference model.
* Heap objects are diffed against what was last emitted, so a trace step only
  carries the objects that were created or mutated at that step.
* Depth, collection size, string length and object count are bounded.
"""
import json
import types

_NoneType = type(None)
_SAFE_REPR_TYPES = (range, slice, bytes, bytearray, type(Ellipsis), type(NotImplemented), memoryview)
_FUNCTION_TYPES = (types.FunctionType, types.LambdaType)
_BUILTIN_FUNC_TYPES = (types.BuiltinFunctionType, types.BuiltinMethodType, types.MethodWrapperType,
                       types.WrapperDescriptorType, types.MethodDescriptorType)


class Limits:
    def __init__(self, max_depth=8, max_items=60, max_str=300, max_objects=400):
        self.max_depth = max(1, int(max_depth))
        self.max_items = max(1, int(max_items))
        self.max_str = max(8, int(max_str))
        self.max_objects = max(10, int(max_objects))


def _type_name(obj):
    try:
        return type(obj).__name__
    except Exception:  # pragma: no cover - type() never fails, __name__ is a C slot
        return "object"


class Serializer:
    def __init__(self, limits=None):
        self.limits = limits or Limits()
        self._last = {}  # object id -> JSON text of the last emitted encoding
        self._heap = {}
        self._order = []
        self._visited = set()

    # -- step lifecycle ---------------------------------------------------
    def begin(self):
        self._heap = {}
        self._order = []
        self._visited = set()

    def finish(self):
        """Return (reachable ids in discovery order, changed objects)."""
        changed = {}
        for oid in self._order:
            record = self._heap[oid]
            text = json.dumps(record, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
            if self._last.get(oid) != text:
                self._last[oid] = text
                changed[oid] = record
        return list(self._order), changed

    # -- values -----------------------------------------------------------
    def value(self, v, depth=0):
        t = type(v)
        if v is None:
            return {"t": "none"}
        if t is bool:
            return {"t": "bool", "v": v}
        if t is int:
            if -(2 ** 53) < v < 2 ** 53:
                return {"t": "int", "v": v}
            try:
                return {"t": "int", "v": str(v), "big": True}
            except ValueError:  # exceeds int max str digits
                return {"t": "int", "v": "<int with %d bits>" % v.bit_length(), "big": True}
        if t is float:
            if v != v or v in (float("inf"), float("-inf")):
                return {"t": "float", "v": repr(v), "special": True}
            return {"t": "float", "v": v}
        if t is complex:
            return {"t": "complex", "v": repr(v)}
        if t is str:
            if len(v) > self.limits.max_str:
                return {"t": "str", "v": v[: self.limits.max_str], "len": len(v), "cut": True}
            return {"t": "str", "v": v}
        return {"t": "ref", "id": self._object(v, depth)}

    def _object(self, obj, depth):
        oid = str(id(obj))
        if oid in self._visited:
            return oid
        self._visited.add(oid)
        self._order.append(oid)
        if depth >= self.limits.max_depth or len(self._order) > self.limits.max_objects:
            self._heap[oid] = {"k": "elided", "type": _type_name(obj),
                               "why": "depth" if depth >= self.limits.max_depth else "count"}
            return oid
        try:
            self._heap[oid] = self._encode(obj, depth)
        except Exception as exc:  # defensive: unsupported objects never break a trace
            self._heap[oid] = {"k": "other", "type": _type_name(obj),
                               "repr": "<unserializable: %s>" % type(exc).__name__}
        return oid

    def _items(self, iterable, length, depth):
        out = []
        for index, item in enumerate(iterable):
            if index >= self.limits.max_items:
                break
            out.append(self.value(item, depth + 1))
        return out, length > len(out)

    def _encode(self, obj, depth):
        # issubclass(type(obj), ...) never consults obj.__class__, unlike isinstance(),
        # so a user-defined __getattribute__ cannot run here.
        cls = type(obj)
        tname = _type_name(obj)
        if issubclass(cls, list):
            n = list.__len__(obj)
            items, cut = self._items(list.__iter__(obj), n, depth)
            rec = {"k": "list", "type": tname, "items": items, "len": n}
        elif issubclass(cls, tuple):
            n = tuple.__len__(obj)
            items, cut = self._items(tuple.__iter__(obj), n, depth)
            rec = {"k": "tuple", "type": tname, "items": items, "len": n}
        elif issubclass(cls, (set, frozenset)):
            base = set if issubclass(cls, set) else frozenset
            n = base.__len__(obj)
            items, cut = self._items(base.__iter__(obj), n, depth)
            rec = {"k": "set", "type": tname, "items": items, "len": n}
        elif issubclass(cls, dict):
            n = dict.__len__(obj)
            entries = []
            for index, (key, val) in enumerate(dict.items(obj)):
                if index >= self.limits.max_items:
                    break
                entries.append([self.value(key, depth + 1), self.value(val, depth + 1)])
            cut = n > len(entries)
            rec = {"k": "dict", "type": tname, "entries": entries, "len": n}
        elif issubclass(cls, _FUNCTION_TYPES):
            code = obj.__code__
            nparams = code.co_argcount + code.co_kwonlyargcount
            params = list(code.co_varnames[:nparams])
            if code.co_flags & 0x04:
                params.append("*" + code.co_varnames[nparams])
                nparams += 1
            if code.co_flags & 0x08:
                params.append("**" + code.co_varnames[nparams])
            return {"k": "function", "type": tname, "name": obj.__qualname__, "params": params,
                    "line": code.co_firstlineno}
        elif issubclass(cls, types.MethodType):
            func = obj.__func__
            return {"k": "function", "type": "method", "name": getattr(func, "__qualname__", "method"),
                    "params": [], "bound": self.value(obj.__self__, depth + 1)}
        elif issubclass(cls, _BUILTIN_FUNC_TYPES):
            return {"k": "function", "type": tname, "name": getattr(obj, "__qualname__", tname),
                    "params": [], "builtin": True}
        elif issubclass(cls, types.ModuleType):
            return {"k": "module", "type": "module", "name": obj.__name__}
        elif issubclass(cls, type):
            return self._encode_class(obj, depth)
        elif type(obj) in _SAFE_REPR_TYPES:
            text = repr(obj)
            if len(text) > self.limits.max_str:
                text = text[: self.limits.max_str] + "..."
            return {"k": "other", "type": tname, "repr": text}
        elif issubclass(cls, (types.GeneratorType, types.CoroutineType)):
            return {"k": "other", "type": tname, "repr": "<%s %s>" % (tname, obj.__qualname__)}
        else:
            return self._encode_instance(obj, tname, depth)
        if cut:
            rec["cut"] = True
        attrs = self._instance_attrs(obj, depth) if type.__dict__['__module__'].__get__(cls) != "builtins" else None
        if attrs:
            rec["attrs"] = attrs
        return rec

    def _encode_class(self, cls, depth):
        attrs = []
        try:
            namespace = type.__dict__["__dict__"].__get__(cls)
            for name, val in namespace.items():
                if name.startswith("__") and name.endswith("__"):
                    continue
                if len(attrs) >= self.limits.max_items:
                    break
                attrs.append([name, self.value(val, depth + 1)])
        except Exception:
            pass
        return {"k": "class", "type": "type", "name": cls.__qualname__, "attrs": attrs}

    def _instance_attrs(self, obj, depth):
        attrs = []
        try:
            d = object.__getattribute__(obj, "__dict__")
        except Exception:
            d = None
        if type(d) is dict:
            for name, val in dict.items(d):
                if len(attrs) >= self.limits.max_items:
                    break
                if type(name) is str:
                    attrs.append([name, self.value(val, depth + 1)])
        # __slots__ members are read through their C member descriptors.
        try:
            for klass in type.__dict__["__mro__"].__get__(type(obj)):
                slots = type.__dict__["__dict__"].__get__(klass).get("__slots__", ())
                if isinstance(slots, str):
                    slots = (slots,)
                for slot in slots:
                    if slot in ("__dict__", "__weakref__") or len(attrs) >= self.limits.max_items:
                        continue
                    desc = type.__dict__["__dict__"].__get__(klass).get(slot)
                    if type(desc) is types.MemberDescriptorType:
                        try:
                            attrs.append([slot, self.value(desc.__get__(obj, klass), depth + 1)])
                        except AttributeError:
                            pass  # unset slot
        except Exception:
            pass
        return attrs

    def _encode_instance(self, obj, tname, depth):
        return {"k": "instance", "type": tname, "attrs": self._instance_attrs(obj, depth)}

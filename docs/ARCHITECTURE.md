# Architecture

```
┌────────────────────────── Electron main process ──────────────────────────┐
│ windows/mainWindow   security/policy (CSP, sender checks, navigation)     │
│ ipc/register ── validates every request                                   │
│ services/python/runtimeManager  ── discovers & resolves interpreters      │
│ services/python/executionService ─ spawns python, timeouts, kill, batching│
│ services/ai/aiService ── Ollama + OpenAI-compatible streaming             │
│ services/settingsService, credentialStore (safeStorage), logger           │
└──────────────▲───────────────────────────────────────────┬────────────────┘
   invoke/handle│ typed contract (src/shared/ipc.ts)        │ stdio JSON lines
┌──────────────┴────────── preload (sandboxed) ─────┐   ┌──▼──────────────────────────┐
│ contextBridge: window.pyvisual                    │   │ python launch.py -I -B      │
└──────────────▲────────────────────────────────────┘   │  pyvisual_runtime.executor  │
┌──────────────┴──────────── renderer (React) ───────┐  │   sandbox (Job Object, audit│
│ stores: editor · execution · tutor · settings ·    │  │   hook) · tracer (settrace) │
│         layout (Zustand, in memory only)           │  │   serializer · snapshots    │
│ services/python: Trace (HeapStore), navigation,    │  └─────────────────────────────┘
│   variables, callTree, loops, format               │
│ services/ai: contextBuilder                        │
│ components: editor · visualizer · tutor · console  │
└────────────────────────────────────────────────────┘
```

## Key decisions

**1. Record, then replay (not a live stepping debugger).**
Debug mode runs the program under `sys.settrace` and streams a `step` event for every `call`/`line`/`return`/`exception` in user code. The UI navigates the recording. This gives exact step *backward* (the spec asks for snapshots, not reversed execution) and instant random access through the slider and timeline, and it keeps the protocol one-way. The cost: execution is not suspended between steps, so "Pause" pauses playback. Programs that wait for `input()` do pause naturally, and steps stream in while recording, so a user can start exploring before the program finishes.

**2. Python is the source of truth.**
The visualizer only renders what the trace contains. Derived views (loop iteration counts, while-condition outcomes, call trees, variable change status) are computed from recorded events. For example, a condition's truth value is inferred from whether the *next recorded step* entered the loop body; the condition is never re-evaluated, which could have side effects. The AI context labels every fact `[TRACE]` or `[STATIC]`.

**3. Reference model with incremental heap snapshots.**
Frames hold `name → value` pairs. Immutable scalars are encoded inline, and everything else is `{t:"ref", id}` pointing into a heap of objects keyed by CPython `id()`. Each step carries only the objects whose encoding changed since they were last emitted (JSON diff in the runtime), plus the list of reachable ids. The renderer's `HeapStore` keeps a version list per object and rebuilds any step by binary search. Memory grows with the number of *changes*, not steps × heap size. The unit test `heap is incremental` confirms a list is emitted once, not per step.

**4. Serialization never runs user code.**
The serializer uses `issubclass(type(obj), …)` (never `isinstance`, which reads `obj.__class__`), base-class C methods (`list.__iter__`, `dict.items`), `object.__getattribute__(obj, "__dict__")`, member descriptors for `__slots__`, and `repr` only for an allow-list of builtin types. Depth, items per collection, string length and objects per step are all capped. A Python test runs a class with hostile `__repr__`/`__getattribute__`/properties and checks that none of them is invoked.

**5. Main-process AI.**
Provider calls run in the main process. This keeps keys out of the renderer, avoids CORS, and lets the main process enforce the cloud-consent flag and HTTPS. Responses stream back as `ai:chunk` events with a request id, and cancellation uses `AbortController`.

**6. Event batching.**
The execution service collects runtime messages and sends them to the renderer every 30 ms (or every 400 events), and flushes right away on `input_request`, `error` and `done`. The renderer appends steps to a mutable `Trace` and bumps a `traceVersion` counter, so React re-renders once per batch rather than once per event. The timeline is virtualized. A 5 000-step trace records and renders in a few hundred milliseconds (e2e test).

**7. Runtime resolution.**
`runtimeManager` probes candidates with `python -I -c <probe>`, removes duplicates by the real `sys.executable`, skips Microsoft Store alias stubs, and requires CPython 3.9+. The bundled interpreter lives at `process.resourcesPath/python-runtime` when packaged and `<repo>/resources/python-runtime` in development. It is located by absolute path, never `PATH`. The runtime scripts (`launch.py`, `pyvisual_runtime/`) ship as `extraResources` outside the asar, so any interpreter can read them. Python's embeddable `._pth` and the `-I` flag both stop the script folder from joining `sys.path`, so `launch.py` adds it explicitly and the executor removes it again before user code runs.

**8. No persistence of code.**
The editor store is a plain Zustand store with no persist middleware. The files the app itself writes in `userData` are `settings.json` (through a schema validator that keeps only known fields), `credentials.bin` (the encrypted API key, if you save one) and diagnostic logs. None of them contain source code.

## Execution protocol (summary)

Runtime → main (one JSON object per line): `ready`, `meta` (static loop/line info from `ast`), `out`/`err`, `step`, `input_request`, `truncated`, `error`, `done`. The main process adds `host_started`, `host_stderr`, `host_malformed` and `host_exit` (reason: completed / stopped / timeout / output_limit / crashed / spawn_failed). Types are in `src/shared/protocol.ts`, and messages are structurally validated (`isRuntimeMessage`) before they are forwarded.

Main → runtime (stdin): first line is the run config `{code, mode, limits}`; each later line answers an `input()` call.

## Testing strategy

| Layer | Tool | Notes |
|---|---|---|
| Python runtime | unittest (`python/tests`) | Runs `launch.py` in a subprocess exactly like the app does; covers the 10 spec programs, the sandbox, limits and serializer safety. Also runs against the bundled interpreter |
| Renderer logic | Vitest | Uses fixtures recorded from the real runtime (`python/tests/make_fixtures.py`), so trace logic is tested against genuine traces |
| Components | Vitest + Testing Library (jsdom) | Variable inspector, call stack |
| App | Playwright `_electron` | Launch, security preferences, no web storage, run, debug, navigation, tabs, loops, exceptions, stdin, stop/timeout, large traces, settings, panels |
| AI | Playwright + real Ollama | Trace-grounded explanations, follow-ups, OpenAI-compatible SSE path, consent gate, error handling |
| Installed build | Playwright with `executablePath` | Bundled runtime as default with a stripped `PATH`, switching to system Python and back |

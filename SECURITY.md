# Security model

PyVisual runs code that the user types. It is designed for learners running their own programs. **It is not a safe environment for running untrusted or hostile code.** A normal child process, even with the measures below, is not a sandbox in the strong sense.

## Electron hardening

- `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false` (verified by the e2e suite).
- The preload exposes one narrow, typed API (`window.pyvisual`). There is no raw `ipcRenderer` and no Node primitives.
- Every IPC handler checks that the sender is the app's own top-level frame (`file://` in production, the dev-server URL in development) and validates its inputs (types, sizes, enumerations).
- A strict Content-Security-Policy applies (`script-src 'self'`, no remote connections, `object-src 'none'`). Monaco is bundled locally; there is no CDN.
- Navigation away from the app, `<webview>`, new windows and all permission requests (camera, notifications, ...) are denied. External links open in the default browser, and only for `http(s)`.

## Python execution isolation

Each run is a new `python -I -B -X utf8 -u launch.py` child process. The Python process has **no** access to Electron IPC; it talks JSON lines over stdio to the main process only.

| Layer | Measure | Enforced by |
|---|---|---|
| Process | separate child process; killed with `TerminateProcess` + `taskkill /T /F` on Stop, timeout or app exit | main process |
| Time | wall-clock timeout (paused while waiting for `input()`) | main process |
| CPU | per-process user-mode CPU time limit | Windows Job Object |
| Memory | per-process commit limit; allocations beyond it raise `MemoryError` | Windows Job Object |
| Processes | active-process limit of 1 (no child processes) | Windows Job Object |
| UI | clipboard, desktop, global atoms and system-parameter restrictions | Windows Job Object |
| Environment | empty environment except `SystemRoot`, a minimal `PATH` and `TEMP`/`HOME` pointing at the run folder. Isolated mode ignores `PYTHON*` variables and user site-packages | main process + `-I` |
| Filesystem | per-run temp working folder, deleted afterwards. Writes allowed only inside it; reads only inside it and the interpreter's own folders | audit hook (PEP 578) |
| Network | `socket.connect/bind/getaddrinfo/...`, `urllib`, `http.client` and similar events blocked | audit hook |
| Native code | `ctypes.*` events blocked once setup finishes; `winreg`, `_winapi.CreateProcess`, `os.system/exec*/spawn*/startfile` blocked | audit hook |
| Output | output-size limit in the runtime; protocol-size limit and malformed-line handling in the main process | both |
| Tracing | the serializer never calls user-defined code (`repr`, properties, `__getattribute__`): it uses exact-type checks and C-level accessors, with depth/item/object limits | serializer |

On POSIX the runtime applies the equivalent `setrlimit` limits (address space, CPU, `NPROC`, core dumps). This path is untested; Windows is the target platform.

### Known limitations (why this is not a security boundary)

- **Audit hooks are a guard rail, not a wall.** They run inside the same interpreter as the user code. Native extension modules, interpreter bugs, or creative use of objects that are already loaded may get around them. Blocking `ctypes` closes the obvious route, not every route.
- The process runs **as the logged-in user** with that user's token. It is not an AppContainer or a low-integrity process, and it has no restricted token. If the audit hook is bypassed, the code has the user's full permissions.
- Network blocking happens at the Python level only. There is no firewall rule for the interpreter.
- Reads of the Python installation and the standard library are allowed (imports need them).
- Job Object limits apply to the Python process itself, which the runtime assigns to the job before it reads any user code.

### What would be needed for hostile code

Run the interpreter in an **AppContainer** (or under a restricted token at low integrity) with no network capability and an ACL'd working folder, created by a small native helper; or use a VM/container (Windows Sandbox, WSL2, Hyper-V isolated containers). This needs native code (C++/Rust, or a signed helper), and it was deliberately left out of V1. Until something like that exists, do not describe PyVisual as safe for arbitrary code.

## Privacy

- Source code is never persisted: no auto-save, project files, history, localStorage, sessionStorage or IndexedDB (checked by the e2e suite). Code, output, traces and the tutor conversation live in renderer memory and disappear when the app closes.
- The settings file (`%APPDATA%\pyvisual\settings.json`) holds only settings. The validator drops unknown fields, so code cannot end up there by accident (unit-tested).
- API keys are encrypted with `safeStorage` (DPAPI) in `credentials.bin`. They are used only in the main process and never sent to the renderer.
- Diagnostic logs (`%APPDATA%\pyvisual\logs`) record events, durations, code length and error categories. They never record source code, program output, prompts or keys.
- AI requests are only made on an explicit user action. Cloud (non-loopback) endpoints need a per-session confirmation in the UI, and the main process refuses cloud requests that lack that consent flag. Cloud endpoints must use HTTPS.

## Reporting

This is a learning project. Report security issues privately to the maintainers rather than in a public issue.

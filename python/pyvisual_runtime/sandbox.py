"""Best-effort process confinement applied before user code runs.

IMPORTANT: this is defence in depth, NOT a security boundary. See SECURITY.md.

Layers
------
1. Windows Job Object (via ctypes, applied to the current process):
   * per-process memory limit (allocations beyond it raise MemoryError)
   * per-process user-mode CPU time limit (the OS terminates the process)
   * active process limit of 1 (user code cannot spawn child processes)
   * UI restrictions (clipboard, desktop switching, system parameters, ...)
   POSIX: equivalent ``resource.setrlimit`` limits.
2. A CPython audit hook (PEP 578) that refuses process creation, network
   access, native-library loading (ctypes), registry access, writes outside the
   per-run sandbox directory and reads outside the Python installation /
   sandbox directory. Audit hooks cannot be removed from Python code, but they
   can be bypassed by native code, so they are a guard rail rather than a wall.
"""
import os
import sys

_BLOCKED_EXACT = {
    "subprocess.Popen", "os.system", "os.startfile", "os.fork", "os.forkpty", "os.kill", "os.killpg",
    "os.posix_spawn", "os.posix_spawnp", "pty.spawn", "_winapi.CreateProcess", "_winapi.CreateNamedPipe",
    "_winapi.OpenProcess", "_winapi.TerminateProcess", "socket.connect", "socket.bind",
    "socket.getaddrinfo", "socket.gethostbyname", "socket.gethostbyaddr", "socket.sendto",
    "socket.sendmsg", "urllib.Request", "webbrowser.open", "ftplib.connect",
    "smtplib.connect", "poplib.connect", "imaplib.open", "telnetlib.Telnet.open", "http.client.connect",
    "os.chroot", "os.setuid",
}
_BLOCKED_PREFIXES = ("os.exec", "os.spawn", "ctypes.", "winreg.", "_winapi.Create", "mmap.")
_WRITE_EVENTS = {
    "os.remove": (0,), "os.unlink": (0,), "os.rmdir": (0,), "os.mkdir": (0,), "os.rename": (0, 1),
    "os.replace": (0, 1), "os.chmod": (0,), "os.chown": (0,), "os.link": (0, 1), "os.symlink": (0, 1),
    "os.truncate": (0,), "os.utime": (0,), "shutil.rmtree": (0,), "shutil.copyfile": (1,),
    "shutil.copytree": (1,), "shutil.move": (0, 1), "shutil.chown": (0,), "os.chflags": (0,),
    "os.lchflags": (0,), "os.lchmod": (0,), "os.setxattr": (0,), "os.removexattr": (0,),
}
_LIST_EVENTS = {"os.listdir": 0, "os.scandir": 0, "glob.glob": 0}


class SandboxViolation(PermissionError):
    pass


def _norm(path):
    return os.path.normcase(os.path.realpath(os.path.abspath(path)))


class AuditPolicy:
    def __init__(self, sandbox_dir, read_roots):
        self.sandbox_dir = _norm(sandbox_dir)
        self.read_roots = tuple(sorted({_norm(r) for r in read_roots if r}))
        self.enabled = False
        self._in_hook = False

    def _inside(self, path, roots):
        try:
            if isinstance(path, int):
                return True  # already-open file descriptor
            if isinstance(path, bytes):
                path = os.fsdecode(path)
            if not isinstance(path, str):
                return True
            p = _norm(path)
        except Exception:
            return False
        for root in roots:
            if p == root or p.startswith(root.rstrip("\\/") + os.sep):
                return True
        return False

    def __call__(self, event, args):
        if not self.enabled or self._in_hook:
            return
        self._in_hook = True
        try:
            self._check(event, args)
        finally:
            self._in_hook = False

    def _check(self, event, args):
        if event in _BLOCKED_EXACT:
            raise SandboxViolation("PyVisual sandbox: '%s' is not allowed" % event)
        if event.startswith(_BLOCKED_PREFIXES):
            raise SandboxViolation("PyVisual sandbox: '%s' is not allowed" % event)
        if event == "open":
            path = args[0] if args else None
            mode = args[1] if len(args) > 1 else "r"
            flags = args[2] if len(args) > 2 else 0
            writing = (isinstance(mode, str) and any(c in mode for c in "wax+")) or (
                isinstance(flags, int) and flags & (os.O_WRONLY | os.O_RDWR | os.O_CREAT | os.O_APPEND | os.O_TRUNC))
            if writing:
                if not self._inside(path, (self.sandbox_dir,)):
                    raise SandboxViolation("PyVisual sandbox: writing outside the session folder is not allowed")
            elif not self._inside(path, self.read_roots + (self.sandbox_dir,)):
                raise SandboxViolation("PyVisual sandbox: reading files outside the session folder is not allowed")
            return
        idx = _WRITE_EVENTS.get(event)
        if idx is not None:
            for i in idx:
                if i < len(args) and args[i] is not None and not self._inside(args[i], (self.sandbox_dir,)):
                    raise SandboxViolation("PyVisual sandbox: '%s' outside the session folder is not allowed" % event)
            return
        li = _LIST_EVENTS.get(event)
        if li is not None and li < len(args) and args[li] is not None:
            if not self._inside(args[li], self.read_roots + (self.sandbox_dir,)):
                raise SandboxViolation("PyVisual sandbox: listing folders outside the session folder is not allowed")


# --------------------------------------------------------------------------- #
# Windows Job Object
# --------------------------------------------------------------------------- #
def _apply_windows_job(memory_mb, cpu_seconds):
    import ctypes
    from ctypes import wintypes

    class IO_COUNTERS(ctypes.Structure):
        _fields_ = [(n, ctypes.c_ulonglong) for n in (
            "ReadOperationCount", "WriteOperationCount", "OtherOperationCount",
            "ReadTransferCount", "WriteTransferCount", "OtherTransferCount")]

    class BASIC_LIMIT(ctypes.Structure):
        _fields_ = [("PerProcessUserTimeLimit", ctypes.c_longlong), ("PerJobUserTimeLimit", ctypes.c_longlong),
                    ("LimitFlags", wintypes.DWORD), ("MinimumWorkingSetSize", ctypes.c_size_t),
                    ("MaximumWorkingSetSize", ctypes.c_size_t), ("ActiveProcessLimit", wintypes.DWORD),
                    ("Affinity", ctypes.c_size_t), ("PriorityClass", wintypes.DWORD),
                    ("SchedulingClass", wintypes.DWORD)]

    class EXTENDED_LIMIT(ctypes.Structure):
        _fields_ = [("BasicLimitInformation", BASIC_LIMIT), ("IoInfo", IO_COUNTERS),
                    ("ProcessMemoryLimit", ctypes.c_size_t), ("JobMemoryLimit", ctypes.c_size_t),
                    ("PeakProcessMemoryUsed", ctypes.c_size_t), ("PeakJobMemoryUsed", ctypes.c_size_t)]

    class UI_RESTRICTIONS(ctypes.Structure):
        _fields_ = [("UIRestrictionsClass", wintypes.DWORD)]

    kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
    kernel32.CreateJobObjectW.restype = wintypes.HANDLE
    kernel32.CreateJobObjectW.argtypes = [ctypes.c_void_p, wintypes.LPCWSTR]
    kernel32.SetInformationJobObject.argtypes = [wintypes.HANDLE, ctypes.c_int, ctypes.c_void_p, wintypes.DWORD]
    kernel32.AssignProcessToJobObject.argtypes = [wintypes.HANDLE, wintypes.HANDLE]
    kernel32.GetCurrentProcess.restype = wintypes.HANDLE

    job = kernel32.CreateJobObjectW(None, None)
    if not job:
        raise OSError(ctypes.get_last_error(), "CreateJobObject failed")

    JOB_OBJECT_LIMIT_PROCESS_TIME = 0x2
    JOB_OBJECT_LIMIT_ACTIVE_PROCESS = 0x8
    JOB_OBJECT_LIMIT_PROCESS_MEMORY = 0x100
    JOB_OBJECT_LIMIT_DIE_ON_UNHANDLED_EXCEPTION = 0x400
    JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE = 0x2000

    info = EXTENDED_LIMIT()
    flags = JOB_OBJECT_LIMIT_ACTIVE_PROCESS | JOB_OBJECT_LIMIT_DIE_ON_UNHANDLED_EXCEPTION | \
        JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
    info.BasicLimitInformation.ActiveProcessLimit = 1
    if memory_mb:
        flags |= JOB_OBJECT_LIMIT_PROCESS_MEMORY
        info.ProcessMemoryLimit = int(memory_mb) * 1024 * 1024
    if cpu_seconds:
        flags |= JOB_OBJECT_LIMIT_PROCESS_TIME
        info.BasicLimitInformation.PerProcessUserTimeLimit = int(cpu_seconds * 10_000_000)
    info.BasicLimitInformation.LimitFlags = flags
    if not kernel32.SetInformationJobObject(job, 9, ctypes.byref(info), ctypes.sizeof(info)):
        raise OSError(ctypes.get_last_error(), "SetInformationJobObject(limits) failed")

    ui = UI_RESTRICTIONS(0xFF)  # all JOB_OBJECT_UILIMIT_* flags
    kernel32.SetInformationJobObject(job, 4, ctypes.byref(ui), ctypes.sizeof(ui))

    if not kernel32.AssignProcessToJobObject(job, kernel32.GetCurrentProcess()):
        raise OSError(ctypes.get_last_error(), "AssignProcessToJobObject failed")
    # The handle is intentionally kept open for the lifetime of the process.
    return ["job-object", "memory-limit" if memory_mb else None, "cpu-limit" if cpu_seconds else None,
            "no-child-processes", "ui-restrictions"]


def _apply_posix_limits(memory_mb, cpu_seconds):
    import resource  # noqa: WPS433 (POSIX only)
    applied = []
    if memory_mb:
        limit = int(memory_mb) * 1024 * 1024
        resource.setrlimit(resource.RLIMIT_AS, (limit, limit))
        applied.append("memory-limit")
    if cpu_seconds:
        sec = int(cpu_seconds) + 1
        resource.setrlimit(resource.RLIMIT_CPU, (sec, sec))
        applied.append("cpu-limit")
    if hasattr(resource, "RLIMIT_NPROC"):
        try:
            resource.setrlimit(resource.RLIMIT_NPROC, (0, 0))
            applied.append("no-child-processes")
        except (ValueError, OSError):
            pass
    resource.setrlimit(resource.RLIMIT_CORE, (0, 0))
    return applied


def apply(sandbox_dir, runtime_dir, memory_mb=512, cpu_seconds=None, network=False, filesystem=False):
    """Apply OS limits and install the audit hook. Returns a feature report."""
    report = {"applied": [], "warnings": []}
    try:
        if os.name == "nt":
            report["applied"] += [f for f in _apply_windows_job(memory_mb, cpu_seconds) if f]
        else:
            report["applied"] += _apply_posix_limits(memory_mb, cpu_seconds)
    except Exception as exc:  # keep running, but tell the user limits are missing
        report["warnings"].append("OS resource limits unavailable: %s" % exc)

    read_roots = [sys.prefix, sys.base_prefix, sys.exec_prefix, sys.base_exec_prefix, runtime_dir]
    read_roots += [p for p in sys.path if p and os.path.isdir(p)]
    policy = AuditPolicy(sandbox_dir, read_roots)
    sys.addaudithook(policy)
    report["applied"].append("audit-hook")
    report["policy"] = policy
    return report

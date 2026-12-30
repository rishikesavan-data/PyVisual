# PyVisual

### AI-Powered Python Desktop IDE with Interactive Code Visualization

**Write code. Run code. See what happens. Understand why.**

PyVisual is a Windows desktop application designed to help Python learners and developers understand how their code works internally.

It combines Microsoft's Monaco Editor, a local Python execution environment, an interactive code visualizer, and an AI-powered programming tutor in one desktop application.

Instead of showing only the final output of a program, PyVisual records its execution process and allows users to explore variable changes, loop iterations, function calls, object references, and recursion.

An integrated AI tutor helps explain code and its execution using actual runtime information.

Python execution and visualization work locally without requiring an internet connection. AI assistance is optional and supports both local and cloud-based language models.

---

## Table of Contents

- [Why PyVisual?](#why-pyvisual)
- [Features](#features)
- [How It Works](#how-it-works)
- [Application Interface](#application-interface)
- [Technology Stack](#technology-stack)
- [Installation](#installation)
- [Getting Started](#getting-started)
- [AI Tutor Configuration](#ai-tutor-configuration)
- [Python Runtime Configuration](#python-runtime-configuration)
- [Keyboard Shortcuts](#keyboard-shortcuts)
- [Project Architecture](#project-architecture)
- [Project Structure](#project-structure)
- [Privacy and Data Handling](#privacy-and-data-handling)
- [Security Considerations](#security-considerations)
- [Testing](#testing)
- [Building from Source](#building-from-source)
- [Troubleshooting](#troubleshooting)
- [Known Limitations](#known-limitations)
- [Project Status](#project-status)
- [Roadmap](#roadmap)
- [Contributing](#contributing)
- [AI-Assisted Development](#ai-assisted-development)
- [License](#license)

---

## Why PyVisual?

When learning Python, understanding a program's output is not always enough.

Consider this example:

```python
numbers = [10, 20, 30]

total = 0

for number in numbers:
    total += number

print(total)
```

A conventional Python editor executes the program and displays:

```text
60
```

But what happens internally?

- How does the loop execute?
- What happens to `number` during each iteration?
- How does `total` change?
- How do variables reference Python objects?
- What happens when a function calls another function?
- How does recursion build and unwind the call stack?

PyVisual helps answer these questions by recording actual Python execution events and converting them into interactive visual representations.

Users can navigate through execution history, inspect variables, explore object references, and ask the AI tutor to explain what happened.

**The goal is not just to execute Python code. It is to understand the logic behind it.**

---


## Application Preview

![PyVisual Desktop Application](/Screenshot/Image.png)

*PyVisual desktop interface showing the Monaco Editor, interactive Code Visualizer, AI Tutor, execution controls, and output console.*


## Features

### 1. Monaco Code Editor

PyVisual uses Microsoft's Monaco Editor, the editor technology behind Visual Studio Code.

Features:

- Python syntax highlighting.
- Code folding.
- Bracket matching.
- Multi-cursor editing.
- Find and replace.
- Automatic indentation.
- Offline IntelliSense.
- Python keywords and built-in suggestions.
- Code snippets.
- Suggestions for names and common methods in the current file.
- Live syntax checking.
- Breakpoint management.
- Current execution line highlighting.
- Adjustable font size.
- Word wrapping.

The editor works locally and does not require an internet connection.

### 2. Local Python Execution

Python programs execute in a separate Python process rather than inside the Electron renderer.

Features:

- Execute Python programs.
- Debug Python programs.
- Capture standard output (`stdout`).
- Capture standard error (`stderr`).
- Support Python `input()`.
- Display execution time.
- Display exit codes.
- Stop and restart execution.
- Execution time limits.
- CPU and memory limits.
- Output size limits.

Supports both system-installed Python and a bundled Python runtime.

### 3. Interactive Code Visualizer

The visualizer uses actual Python execution events captured through `sys.settrace()`.

**Memory Visualizer**

- Displays execution frames and objects.
- Shows references between variables and objects.
- Visualizes shared references and aliasing.
- Helps understand Python's object-reference model.

Example:

```python
a = [10, 20, 30]
b = a

b.append(40)
```

Both `a` and `b` refer to the same list object. PyVisual visualizes this relationship through reference arrows.

**Variable Inspector**

Displays:

- Variable name and current value.
- Data type.
- Scope.
- Previous value.
- Variable creation and reassignment.
- Mutation and deletion.

**Call Stack**

Displays:

- Active function calls.
- Function arguments.
- Local variables.
- Return values.
- Recursive calls.
- Stack unwinding.
- Function execution history.

**Loop Visualization**

Displays:

- Current iteration.
- Iteration count.
- Loop variable.
- While-condition outcome.
- `break` and `continue` behaviour.

**Execution Timeline**

- Navigate through recorded execution steps.
- Move forward and backward.
- Inspect individual execution events.
- Track execution progression.
- View the current source line.

**Exception Visualization**

- Display exception type.
- Show error messages.
- Identify the failing source line.
- Display traceback information.

### 4. Step-by-Step Execution

PyVisual provides interactive execution controls.

| Control | Function |
|---|---|
| Run | Execute Python code |
| Debug | Record execution for visualization |
| Stop | Stop the running process |
| Restart | Restart execution |
| Step Forward | Move to the next recorded state |
| Step Backward | Return to the previous recorded state |
| Step Into | Navigate into function execution |
| Step Over | Navigate over function execution |
| Step Out | Move out of the current function |
| Continue | Continue playback |
| Reverse Continue | Navigate backward to a previous breakpoint |
| Play/Pause | Control playback |
| Speed | Adjust playback speed from 0.5× to 4× |

**Note:** Debug mode records execution and allows users to replay captured states. Moving backward restores a previous visualization snapshot; it does not reverse the Python interpreter.

### 5. AI-Powered Programming Tutor

The AI tutor helps users understand their Python programs through contextual explanations.

Available modes:

| Mode | Purpose |
|---|---|
| Explain Code | Explain Python code line by line |
| Explain Execution | Explain actual program execution |
| Find Logic Errors | Identify potential logical mistakes |
| Give Me a Hint | Provide progressive hints |
| Explain Variables | Explain variable values and changes |
| Explain Functions | Explain function calls and return values |
| Explain Recursion | Explain recursive execution and stack unwinding |
| Ask Anything | Ask questions about Python and the current program |

The AI tutor can receive relevant context, including:

- Current Python source code.
- Selected code.
- Current execution step.
- Current source line.
- Variable information.
- Call-stack information.
- Execution trace excerpts.
- Runtime errors.
- Program output.

AI context distinguishes between:

- `[TRACE]` — Information captured from actual execution.
- `[STATIC]` — Information derived from code without executing it.

This helps distinguish actual runtime behaviour from static code analysis.

---

## How It Works

PyVisual separates Python execution, visualization, and AI explanations into independent components.

### Application workflow

```text
              USER
                |
                v
        MONACO CODE EDITOR
                |
                v
         EXECUTION REQUEST
                |
                v
          ELECTRON MAIN
                |
                v
        PYTHON EXECUTION
          (Child Process)
                |
          +-----+-----+
          |           |
          v           v
        OUTPUT    TRACE EVENTS
                      |
                      v
                 TRACE ENGINE
                      |
                      v
                 VISUALIZER
                      |
          +-----------+
          |
          v
       REACT INTERFACE
          |
          v
        AI TUTOR
          |
     +----+----+
     |         |
     v         v
   OLLAMA   CLOUD LLM
```

### Execution workflow

1. Write Python code in Monaco Editor.
2. Select Run or Debug.
3. PyVisual sends the source code to its Python execution service.
4. Python executes in a separate process.
5. The execution service captures output and runtime events.
6. Structured events are transferred to the application.
7. The visualizer builds execution snapshots.
8. Users navigate through the recorded execution.
9. When requested, the AI tutor receives relevant code and execution context.
10. The AI explains the program's behaviour.

The visualizer uses actual runtime events rather than simulating Python execution in JavaScript.

---

## Application Interface

The desktop workspace contains four primary areas.

| Area | Responsibility |
|---|---|
| Editor | Write and edit Python code |
| Visualizer | Understand execution visually |
| AI Tutor | Ask questions and receive explanations |
| Output Console | View program output and errors |

The visualizer provides four views:

- Memory.
- Variables.
- Call Stack.
- Timeline.

The interface also includes execution controls, runtime information, session controls, and application settings.

---

## Technology Stack

| Layer | Technology |
|---|---|
| Desktop framework | Electron 45 |
| Build tooling | electron-vite |
| Frontend | React 19 |
| Programming language | TypeScript (Strict Mode) |
| Styling | Tailwind CSS 4 |
| Code editor | Monaco Editor |
| State management | Zustand |
| Icons | Lucide React |
| Python runtime | CPython 3.9+ |
| Execution tracing | Python `sys.settrace()` |
| Static analysis | Python AST |
| Runtime security | Python audit hooks, Windows Job Objects |
| Local AI | Ollama |
| Cloud AI | OpenAI-compatible HTTP APIs |
| Unit testing | Vitest |
| UI testing | Testing Library |
| End-to-end testing | Playwright |
| Python testing | Python `unittest` |
| Windows packaging | electron-builder / NSIS |

---

# Installation

There are two ways to get PyVisual:

1. **Download the Windows installer from [GitHub Releases](../../releases/latest).** Recommended for most users.
2. **Run from source** if you want to explore, modify, or contribute to the project.

> **Note:** Cloning this repository or downloading it as a ZIP does **not** include the installer. The repository contains only source code. The installer is a separate download on the [Releases page](../../releases).

## Option 1: Install the Windows Application (Recommended)

You need Windows 10 or 11 (64-bit). You do not need Git, Node.js, npm, or Python.

### Step 1: Download the installer

1. Open the [latest release](../../releases/latest).
2. Under **Assets**, download `PyVisual-Setup-<version>.exe` (for example, `PyVisual-Setup-1.0.0.exe`).

The "Source code" archives listed under Assets do not contain the installer.

### Step 2: Run the installer

Double-click the downloaded file and follow the instructions. You can choose the installation folder.

The installer is not code-signed, so Windows SmartScreen may show a warning. If you downloaded the file from this repository's Releases page and want to continue, select **More info**, then **Run anyway**.

### Step 3: Launch PyVisual

Open PyVisual from the Start Menu or the Desktop shortcut.

PyVisual includes its own Python runtime, so you can run programs right away. You only need to configure an AI provider if you want AI-assisted explanations.

### Updating PyVisual

Close PyVisual, download the newer installer from the [Releases page](../../releases), and run it.

### Uninstalling PyVisual

Open **Windows Settings → Apps → Installed apps**, find PyVisual, and select **Uninstall**.

---

## Option 2: Run from Source (Development)

Choose this option if you want to:

- Explore the implementation.
- Modify application functionality.
- Develop new features.
- Fix bugs.
- Contribute to PyVisual.

A clone does not include the installer or the bundled Python runtime. By default, the development app uses Python installed on your system. To build the installer yourself, see [Building from Source](#building-from-source).

### Prerequisites

| Software | Requirement |
|---|---|
| Operating System | Windows 10/11 (64-bit) |
| Node.js | 22.13 or newer |
| npm | 10 or newer |
| Python | 3.9 or newer for system runtime |
| Git | Required |

### Step 1: Clone the repository

On this repository's GitHub page, select **Code**, copy the HTTPS URL, and run `git clone` with it:

```powershell
git clone <repository-url> pyvisual
```

`<repository-url>` is a placeholder. Replace it with the URL you copied.

### Step 2: Navigate to the project

```powershell
cd pyvisual
```

### Step 3: Install dependencies

```powershell
npm ci
```

### Step 4: Start the development application

```powershell
npm run dev
```

Electron launches the PyVisual desktop application.

No separate web server or browser is required.

---

## Getting Started

### Running a Python program

1. Launch PyVisual.
2. Write your Python code in Monaco Editor.
3. Click **Run** or press `F5`.
4. View the result in the Output Console.

### Debugging a Python program

1. Write your Python program.
2. Click **Debug** or press `F6`.
3. PyVisual records the program's execution.
4. Open the Visualizer.
5. Explore Memory, Variables, Call Stack, and Timeline.
6. Use the execution controls to navigate through recorded states.

### Example program

Try the following program:

```python
def factorial(n):
    if n == 1:
        return 1

    return n * factorial(n - 1)


scores = [72, 95, 88]

total = 0

for score in scores:
    total += score

print("Total:", total)
print("Factorial:", factorial(4))
```

Use Debug to explore:

- List creation.
- Variable changes.
- Loop iterations.
- Function calls.
- Recursive execution.
- Call-stack growth.
- Return values.

---

## AI Tutor Configuration

PyVisual supports two AI integration options.

### Option 1: Local AI using Ollama

Ollama allows users to run compatible language models locally.

This is recommended for users who want AI assistance without transmitting code to a cloud provider.

**Step 1: Install Ollama**

https://ollama.com/

**Step 2: Download a model**

Open PowerShell:

```powershell
ollama pull llama3.2
```

You can use another compatible model if preferred.

**Step 3: Start Ollama**

```powershell
ollama serve
```

If Ollama is already running as a background service, starting another instance is unnecessary.

**Step 4: Configure PyVisual**

Open:

```text
Settings → AI Tutor
```

Choose the local Ollama provider and select your installed model.

The AI tutor can now answer questions about your code and execution context.

Local AI performance depends on available hardware and the selected model.

### Option 2: Cloud AI using an OpenAI-compatible API

PyVisual supports cloud providers that expose an OpenAI-compatible HTTP API.

Open:

```text
Settings → AI Tutor
```

Configure:

| Setting | Description |
|---|---|
| Provider | OpenAI-compatible API |
| Base URL | Provider API endpoint |
| Model | Model identifier |
| API Key | Provider authentication key |

Example OpenAI API configuration:

```text
Base URL:
https://api.openai.com/v1

Model:
Your supported model identifier

API Key:
Your own API key
```

Other compatible providers can be configured using their respective endpoints.

**Cloud AI privacy:**

- Requests are sent only when the user explicitly invokes an AI feature or sends a message.
- Relevant source code and execution context may be transmitted to the selected provider.
- API credentials are encrypted using Windows DPAPI through Electron `safeStorage`.
- API keys are not exposed to the React renderer.
- HTTPS is required for non-local endpoints.

AI assistance is optional. Python execution and visualization do not depend on cloud AI.

---

## Python Runtime Configuration

PyVisual supports both system-installed and bundled Python interpreters.

Open:

```text
Settings → Python Runtime
```

### System Python

PyVisual can discover installed interpreters through:

- Windows Python launcher (`py`).
- PEP 514 registry entries.
- PATH environment variable.
- Common installation directories.
- Manual interpreter selection.

System interpreters must be CPython 3.9 or newer.

PyVisual does not modify or overwrite existing Python installations.

### Bundled Python

PyVisual supports a bundled CPython 3.13 runtime based on the official CPython 3.13.17 embeddable distribution.

The bundled runtime works independently of system Python.

It includes the Python standard library but does not include:

- pip.
- tkinter.
- Third-party Python packages.

For packages such as NumPy, use a suitable system Python interpreter.

### Runtime selection

| Mode | Development | Installed application |
|---|---|---|
| Automatic | Best available system Python → bundled Python | Bundled Python → system Python |
| Bundled Python | Bundled Python, after fetching it | Bundled Python |
| System Python | Selected interpreter | Selected interpreter |

---

## Keyboard Shortcuts

| Shortcut | Action |
|---|---|
| F5 | Run |
| F6 | Debug and record execution |
| Shift + F5 | Stop |
| Ctrl + Shift + F5 | Restart |
| F10 | Step Over |
| F11 | Step Into |
| Shift + F11 | Step Out |
| Alt + Left | Step Backward |
| Alt + Right | Step Forward |
| F8 | Continue |
| Shift + F8 | Reverse Continue |
| F9 | Toggle Breakpoint |
| Ctrl + 1 | Toggle Editor |
| Ctrl + 2 | Toggle Visualizer |
| Ctrl + 3 | Toggle AI Tutor |
| Ctrl + J | Toggle Console |
| Ctrl + , | Open Settings |
| Ctrl + = | Increase Editor Font Size |
| Ctrl + - | Decrease Editor Font Size |

---

## Project Architecture

PyVisual uses a modular architecture.

### Electron Main Process

Responsible for:

- Application lifecycle.
- Desktop window management.
- IPC request validation.
- Python interpreter discovery.
- Python process management.
- Execution service.
- AI provider communication.
- Settings management.
- Credential storage.

### Electron Preload

Provides a restricted communication bridge between the React renderer and Electron main process.

The application exposes a typed API through:

```typescript
window.pyvisual
```

The renderer does not receive unrestricted Node.js access.

### React Renderer

Responsible for:

- Monaco Editor.
- Execution toolbar.
- Memory visualizer.
- Variable inspector.
- Call-stack visualization.
- Execution timeline.
- AI Tutor.
- Output Console.
- Application settings.

### Python Runtime

Responsible for:

- Python program execution.
- Runtime tracing.
- Variable inspection.
- Snapshot generation.
- Safe serialization.
- Execution protocol.
- Sandbox restrictions.

Execution events are transferred through JSON Lines over standard input/output.

### AI Service

Responsible for:

- Ollama communication.
- OpenAI-compatible API communication.
- Provider selection.
- Context preparation.
- AI response handling.

For additional technical details, see [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

---

## Project Structure

```text
pyvisual/
│
├── src/
│   ├── main/
│   │   ├── Electron main process
│   │   ├── IPC
│   │   ├── Security policy
│   │   ├── Runtime manager
│   │   ├── Execution service
│   │   ├── AI service
│   │   ├── Settings
│   │   └── Credentials
│   │
│   ├── preload/
│   │   └── Secure contextBridge API
│   │
│   ├── shared/
│   │   ├── IPC contracts
│   │   ├── Execution protocol types
│   │   └── Settings schema
│   │
│   └── renderer/
│       └── React application
│           ├── Editor
│           ├── Visualizer
│           ├── AI Tutor
│           ├── Console
│           ├── Settings
│           ├── Zustand stores
│           └── Trace model
│
├── python/
│   ├── launch.py
│   ├── pyvisual_runtime/
│   │   ├── executor
│   │   ├── tracer
│   │   ├── serializer
│   │   ├── snapshots
│   │   ├── sandbox
│   │   └── protocol
│   │
│   └── tests/
│
├── scripts/
│   └── fetch-python-runtime.mjs
│
├── tests/
│   ├── unit/
│   └── e2e/
│
├── docs/
│   └── ARCHITECTURE.md
│
├── electron.vite.config.ts
├── package.json
├── package-lock.json
├── tsconfig.json
├── README.md
├── LICENSE
└── .gitignore
```

*The structure above is a simplified architectural overview. Individual implementation files may differ.*

These folders are generated locally and are not in the repository: `node_modules/`, `out/` (build output), `resources/python-runtime/` (from `npm run fetch:python`), and `release/` (from `npm run dist`).

---

## Privacy and Data Handling

PyVisual follows a local-first approach.

### Source code handling

- Python source code is held in application memory.
- No automatic code saving.
- No automatic code history.
- No cloud synchronization.
- No database storage for source code.
- No automatic cloud AI requests.

Editor contents are not automatically saved when the application closes.

### Python execution

Python programs execute locally through a separate process.

Python execution does not require a cloud service.

### AI communication

- Local Ollama requests remain on the local computer.
- Cloud AI requests happen only when explicitly initiated.
- Relevant code and execution information are transmitted to the selected cloud provider when cloud AI is used.

### Settings and credentials

Application settings may be persisted separately from source code.

Cloud API credentials are encrypted using Windows DPAPI through Electron `safeStorage`.

---

## Security Considerations

PyVisual implements multiple defensive mechanisms around Python execution:

- Separate Python child processes.
- Execution time limits.
- CPU and memory limits where supported.
- Output limits.
- Restricted environment configuration.
- Python audit hooks.
- Socket restrictions.
- Windows Job Objects.
- Controlled process termination.

**Important:** The current sandbox is a best-effort defence-in-depth implementation, not a security boundary for hostile code.

It should not be treated as a replacement for a properly isolated virtual machine or hardened operating-system sandbox.

Some Python capabilities are restricted, including socket access. This also prevents certain networking-dependent features, such as Windows `asyncio` event loops.

For additional information, see [SECURITY.md](SECURITY.md).

---

## Testing

PyVisual includes automated tests for application logic, the Python runtime, and the desktop interface.

The following commands are intended for contributors and developers running the source code.

### TypeScript checks

```powershell
npm run typecheck
```

Checks TypeScript across the main process, preload, renderer, and end-to-end test code.

### Unit tests

```powershell
npm test
```

Covers:

- Execution trace model.
- Navigation.
- Variables.
- Loops.
- Call tree.
- AI context.
- Settings.
- UI components.

### Python runtime tests

```powershell
npm run test:py
```

Tests:

- Python execution.
- Runtime tracing.
- Serialization safety.
- Execution limits.
- Input/output.
- Sandbox behaviour.
- Specification programs.

To use a specific Python interpreter:

```powershell
$env:PYVISUAL_TEST_PYTHON = "C:\Path\To\python.exe"

npm run test:py
```

### End-to-end tests

Build the application:

```powershell
npm run build
```

Then execute:

```powershell
npm run test:e2e
```

Playwright tests the Electron application.

### AI integration tests

AI end-to-end tests require a running local Ollama server. They are skipped when Ollama is unavailable.

---

## Building from Source

Developers can build their own Windows installer.

### Step 1: Install dependencies

```powershell
npm ci
```

### Step 2: Fetch bundled Python and build

```powershell
npm run dist
```

This command:

1. Downloads the bundled Python runtime.
2. Verifies the downloaded runtime.
3. Builds the Electron application.
4. Packages the application.
5. Generates the Windows NSIS installer.

The generated installer is placed inside:

```text
release/
```

This folder is ignored by Git. Maintainers publish the installer by attaching it to a GitHub Release.

### Build an unpacked application

```powershell
npm run dist:dir
```

The unpacked application is generated inside:

```text
release/win-unpacked/
```

### Installer features

- Per-user installation.
- Custom installation directory.
- Start Menu shortcut.
- Desktop shortcut.
- Application uninstallation.

### Code signing

The current installer is not code-signed.

Windows SmartScreen may display a warning when launching the installer.

For signed release builds, configure:

```text
CSC_LINK
CSC_KEY_PASSWORD
```

Never commit signing certificates or passwords to GitHub.

---

## Troubleshooting

### Application does not launch

Check your Node.js version:

```powershell
node -v
```

For source development, reinstall dependencies:

```powershell
npm ci
```

Then:

```powershell
npm run dev
```

If the installed application fails to launch, verify the installation and consult the project issues.

### Python interpreter not detected

Check:

```powershell
python --version
```

Or:

```powershell
py --version
```

You can also manually select an interpreter:

```text
Settings → Python Runtime → Browse
```

### Bundled Python unavailable during development

Fetch the runtime:

```powershell
npm run fetch:python
```

Then select:

```text
Settings → Python Runtime → Bundled Python
```

### AI tutor cannot connect to Ollama

Check Ollama:

```powershell
ollama --version
```

Check installed models:

```powershell
ollama list
```

Download a model if necessary:

```powershell
ollama pull llama3.2
```

Make sure the Ollama service is running and the correct model is selected in PyVisual.

### Cloud AI authentication fails

Verify:

- API key.
- Base URL.
- Model identifier.
- Provider availability.
- Network connection.

### Python execution stops unexpectedly

Check:

- Execution timeout.
- Memory limits.
- CPU limits.
- Output limits.
- Python interpreter compatibility.

For sandbox-related limitations, see [SECURITY.md](SECURITY.md).

---

## Known Limitations

1. **Record and replay:** Debug executes the program to completion, or until the configured step limit, while recording execution. Playback does not reverse the Python interpreter.

2. **Sandbox security:** The current sandbox is best-effort defence in depth and is not designed as a security boundary against hostile code.

3. **Thread tracing:** Only the main thread is traced.

4. **List comprehensions:** In Python 3.12 and newer, list comprehensions execute inline and do not appear as separate function frames.

5. **IntelliSense:** The current implementation uses static suggestions rather than a full Python language server.

6. **Memory representation:** Immutable scalar values such as integers, floats, strings, booleans, and None are displayed inline. Container identity and aliasing are represented through object references.

7. **Networking:** Socket restrictions prevent some networking-dependent Python features, including Windows asyncio event loops.

---

## Project Status

**Current version: 1.0.0**

| Component | Status |
|---|---|
| Monaco Editor | Implemented |
| Python execution engine | Implemented |
| Runtime tracing | Implemented |
| Memory visualizer | Implemented |
| Variable inspector | Implemented |
| Call-stack visualization | Implemented |
| Loop visualization | Implemented |
| Execution timeline | Implemented |
| Step-by-step navigation | Implemented |
| AI Tutor | Implemented |
| Ollama integration | Implemented |
| OpenAI-compatible API integration | Implemented |
| System Python support | Implemented |
| Bundled Python support | Implemented |
| Automated tests | Implemented |
| Windows installer generation | Implemented |
| Prebuilt installer distribution | Through [GitHub Releases](../../releases) |
| Code signing | Not configured |
| macOS support | Not supported |
| Linux support | Not supported |
| Continuous integration | Not configured |

Test coverage varies by component. Some packaged application tests require an installed build, and AI integration tests require a running Ollama server.

---

## Roadmap

Potential future improvements:

- Stronger isolation using Windows AppContainer or restricted tokens.
- Code-signed Windows installers.
- GitHub Actions continuous integration.
- ESLint integration.
- Python language-server integration for richer IntelliSense.
- Tracing support for additional Python threads.
- Additional visualization improvements.
- Support for additional programming languages.

These are future ideas and are not represented as implemented features.

---

## Contributing

Contributions, bug reports, and suggestions are welcome.

To contribute:

1. Fork this repository.
2. Clone your fork.
3. Create a feature branch.
4. Make your changes.
5. Run the relevant tests.
6. Commit your changes.
7. Open a Pull Request.

Example:

```powershell
git clone <url-of-your-fork> pyvisual

cd pyvisual

git checkout -b feature/your-feature-name

npm ci

npm run dev
```

Please ensure contributions do not introduce unnecessary source-code persistence, unrestricted Node.js access, unsafe Python execution changes, exposed API credentials, or unverified runtime visualizations.

Include a clear description of changes and relevant testing information in your Pull Request.

---

## AI-Assisted Development

PyVisual was developed with the assistance of AI tools, which supported development, testing, and documentation.

AI tools assisted with:

- Source-code implementation.
- Application architecture.
- Feature development.
- Test generation.
- Debugging.
- Documentation.

Product direction, requirements, feature decisions, and iterative development were guided by the project owner.

The project demonstrates building a functional desktop application through AI-assisted development and iterative product development.

AI-generated code should still be reviewed and tested, particularly in areas involving Python execution and sandbox security.

---

## License

PyVisual is released under the [MIT License](LICENSE).

---

## Acknowledgements

PyVisual builds on the following technologies:

- [Electron](https://www.electronjs.org/)
- [React](https://react.dev/)
- [Monaco Editor](https://microsoft.github.io/monaco-editor/)
- [Python](https://www.python.org/)
- [Ollama](https://ollama.com/)
- [TypeScript](https://www.typescriptlang.org/)
- [Tailwind CSS](https://tailwindcss.com/)
- [Zustand](https://zustand.docs.pmnd.rs/)
- [Lucide](https://lucide.dev/)

---

**PyVisual — Write code. Run code. See what happens. Understand why.**
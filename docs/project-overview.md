# Simple Image Tool — Project Overview

> **Type:** Architecture reference
> **Audience:** Developers and AI agents working on this codebase
> **Last updated:** 2026-07-09

---

## 1. Purpose and problem solved

Simple Image Tool is a VS Code extension that brings image editing operations — format conversion, resizing, and color-based background removal (matting) — directly into the editor. Users can trigger operations via right-click context menus in the Explorer, or via natural language through the `@image-tool` GitHub Copilot Chat participant.

The problem it solves: image editing tasks during development (resizing icons, converting screenshots, removing white backgrounds from assets) typically require switching to external tools. This extension keeps the workflow inside VS Code.

## 2. Stack and key decisions

| Layer | Technology | Why |
|---|---|---|
| Extension host | TypeScript (`strict`, ES2021) | VS Code extension API is TypeScript-native; strict mode catches type errors at compile time |
| Image processing | Python 3 (Pillow ≥ 10, numpy ≥ 1.24) | Pillow is the mature, battle-tested Python imaging library; numpy enables efficient pixel manipulation for matting |
| Python runtime | `uv` (virtual env in `python/.venv`) | Fast, dependency-resolution-safe alternative to pip; avoids polluting system Python |
| AI intent | VS Code Language Model API (`gpt-5-mini` family) | Uses the user's existing Copilot subscription; falls back to regex so the extension works without Copilot |
| Build | `tsc` (no bundler) | Extension source is small; CommonJS output loads directly in the extension host |

Rejected alternatives:
- **Sharp (Node.js native)**: would eliminate the Python dependency but lacks the interactive matting / alpha-compositing features Pillow provides
- **OpenAI SDK**: would require the user to supply an API key; VS Code LM API reuses their Copilot access

## 3. Architecture and key principles

```
VS Code Extension Host
├── src/extension.ts          — activate(), registers 4 commands + chat participant
├── src/mattingPanel.ts       — Webview panel for interactive matting (click to pick color)
├── src/uvRunner.ts           — Lazy-bootstraps python/.venv on first use
└── src/skill/
    ├── types.ts              — Shared interfaces: ImageOperation, ParseResult, …
    ├── intentParser.ts       — AI intent (LM API) → regex fallback → ParseResult
    ├── commandExecutor.ts    — ParsedOperation → executeCommand() calls
    └── chatParticipant.ts   — vscode.chat participant handler, follow-up prompts

python/                       — Image processing scripts (called via cp.execFile)
├── convert_image.py
├── resize_image.py
├── image_matting.py
└── requirements.txt          — Pillow>=10.0.0, numpy>=1.24.0
```

**Key principles:**
- **No server**: all processing is local; the extension spawns child processes (`cp.execFile`) to run Python scripts.
- **Lazy Python setup**: `uvRunner.ensurePythonEnv()` creates the venv and installs packages only on first image operation, with VS Code progress UI.
- **AI is optional**: `intentParser.ts` tries the LM API; if unavailable or permission denied, it falls back to regex patterns transparently.
- **WIP = 1 Python child process**: operations are sequential (one `cp.execFile` per file), with a 60-second timeout.

## 4. User-facing interface

### Context menu commands (Explorer right-click on image files)

| Command ID | Title | Trigger file types |
|---|---|---|
| `simple-image-tool.convertImage` | Convert Image Format | jpg, jpeg, png, webp, svg, bmp, tiff, gif |
| `simple-image-tool.imageMatting` | Image Matting | jpg, jpeg, png, webp, bmp, tiff, gif |
| `simple-image-tool.resizeImage` | Resize Image | jpg, jpeg, png, webp, bmp, tiff, gif |

### Chat participant

Participant ID: `simple-image-tool.assistant`, invoked as `@image-tool` in Copilot Chat.

Slash commands: `/convert`, `/resize`, `/matting`

### Configuration settings

| Setting | Default | Values |
|---|---|---|
| `simple-image-tool.uvPath` | `"uv"` | Path to the `uv` binary |
| `simple-image-tool.enableAI` | `true` | `true` / `false` |
| `simple-image-tool.matting.autoExecute` | `"preview"` | `"preview"` / `"execute"` / `"ask"` |

`resetAIPermission` command (Command Palette) re-enables AI intent detection after it was denied.

## 5. Data flow

### Convert / Resize (chat path)

```
User prompt
  → chatParticipant.ts: strip #file: refs, progress indicator
  → intentParser.ts: parseIntentWithAI() — LM API or regex
  → ParseResult { operation: ConvertOperation | ResizeOperation, files: Uri[] }
  → commandExecutor.ts: vscode.commands.executeCommand('simple-image-tool.convertImage', uri, format)
  → extension.ts handler: cp.execFile(python, [script, ...args])
  → python/convert_image.py | resize_image.py
  → JSON { success, output } → VS Code notification
```

### Matting (chat path, preview mode)

```
User prompt → chatParticipant.ts → intentParser.ts
  → MattingOperation { files, colorToRemove, tolerance }
  → commandExecutor.ts: reads 'matting.autoExecute' setting
    → preview: MattingPanel.createOrShow(context, uri, pythonPath, options)
    → execute: cp.execFile(python, [image_matting.py, ...args]) directly
```

### Matting (interactive panel)

```
MattingPanel (Webview)
  → User clicks image → picks color → adjusts tolerance/feather sliders
  → "Apply Matting" → postMessage to extension host
  → extension.ts: cp.execFile(python, [image_matting.py, fsPath, colors, tolerance, feather, outputPath])
  → output: <stem>_matted.png in same directory
```

## 6. Output file conventions

| Operation | Output location | Behaviour |
|---|---|---|
| Convert | `<dir>/<stem>.<targetFormat>` | New file; source preserved |
| Resize | `<dir>/<original filename>` | Overwrites source in place |
| Matting | `<dir>/<stem>_matted.png` | Always PNG; source preserved |

## 7. External dependencies and integrations

- **GitHub Copilot** (optional): the VS Code LM API (`vscode.lm.selectChatModels`) uses the user's Copilot subscription. Extension degrades gracefully without it.
- **`uv`** (required): must be installed on the user's machine. Default lookup is `uv` on PATH; configurable via `simple-image-tool.uvPath`.
- **Pillow ≥ 10.0.0, numpy ≥ 1.24.0**: installed automatically into `python/.venv` on first use.

No external APIs, no network calls from the extension itself.

## 8. Build and packaging

```bash
npm run compile          # tsc → out/  (one-shot)
npm run watch            # tsc --watch
npm run vscode:prepublish  # same as compile, run before packaging
```

The `.vsix` package is produced with `vsce package`. Published packages: `simple-image-tool-0.1.0.vsix`, `simple-image-tool-0.2.0.vsix` exist at the repo root.

`python/.venv` is NOT bundled in the `.vsix` — it is created at runtime on the user's machine.

## 9. Testing

No automated test suite is currently configured. Feature verification is manual via the VS Code Extension Development Host (`F5` in VS Code with the extension open).

The `python/` scripts can be tested in isolation by invoking them directly:

```bash
cd python
uv run python convert_image.py <input> <format>
uv run python resize_image.py <input> <width> <height>
uv run python image_matting.py <input> <colors> <tolerance> <feather> <output>
```

## 10. Deployment and release

- Publisher: `FWcloud916`
- Repository: `https://github.com/FWcloud916/vscode-simple-image-tool`
- Marketplace: VS Code Extension Marketplace (via `vsce publish`)
- No CI/CD pipeline configured.
- Agent skill mirror: `https://github.com/FWcloud916/skill-simple-image-tool` (standalone agent skill, separate repo)

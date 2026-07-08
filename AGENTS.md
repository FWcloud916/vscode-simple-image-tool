# Simple Image Tool — Agent Guide

> **VS Code extension** for image format conversion, resizing, and background removal.
> TypeScript frontend · Python image-processing backend (Pillow/numpy via `uv`).

## Hard constraints

- **Python env**: always managed by `uv` (bootstraps `python/.venv` on first use). Never call `pip` or assume a system Python. (source: `src/uvRunner.ts`)
- **AI intent**: uses `vscode.lm.selectChatModels({ family: 'gpt-5-mini' })` — NOT the OpenAI SDK. Falls back to regex if the model is unavailable. (source: `src/skill/intentParser.ts:22`)
- **Matting output**: always written as PNG (`<stem>_matted.png`) in the same directory as the source. (source: `python/image_matting.py` output path convention)
- **Resize output**: overwrites the source file (same path, same extension). (source: `python/resize_image.py` output path convention)
- **Convert output**: new file `<stem>.<targetFormat>` alongside the source; source is preserved. (source: `python/convert_image.py` output path convention)
- **No server, no database**: this extension is entirely client-side within VS Code. (source: `package.json` — no server/db dependencies declared)

---

## Quick orientation

| Question | Answer |
|---|---|
| What is this? | VS Code extension (`simple-image-tool`) — right-click menus + `@image-tool` GitHub Copilot chat participant |
| Extension entry point | `src/extension.ts` → compiled to `out/extension.js` |
| Chat participant entry | `src/skill/chatParticipant.ts` |
| Intent parsing | `src/skill/intentParser.ts` — AI-first (VS Code LM API, `gpt-5-mini`), regex fallback |
| Image operations | `python/convert_image.py`, `python/resize_image.py`, `python/image_matting.py` |
| Python runtime manager | `uv` — **never use pip directly**; see `src/uvRunner.ts` |

## Doc map

| Task | Read |
|---|---|
| Understand the project | [`docs/project-overview.md`](docs/project-overview.md) |
| Operation type definitions | [`docs/domain-models.md`](docs/domain-models.md) |
| Chat participant usage | [`docs/SKILL_USAGE.md`](docs/SKILL_USAGE.md) |
| Command syntax reference | [`docs/QUICK_REFERENCE.md`](docs/QUICK_REFERENCE.md) |
| Ongoing work / next steps | [`PROGRESS.md`](PROGRESS.md) |

## Real commands

```bash
npm run compile          # tsc one-shot build → out/
npm run watch            # tsc in watch mode
npm run vscode:prepublish  # production build (runs compile)
```

No automated test suite is configured. Verify features manually in the VS Code Extension Development Host (`F5`).

## Settings that affect behaviour

| Setting | Default | Effect |
|---|---|---|
| `simple-image-tool.enableAI` | `true` | Toggle AI intent detection |
| `simple-image-tool.matting.autoExecute` | `preview` | `preview` / `execute` / `ask` |
| `simple-image-tool.uvPath` | `uv` | Path to the `uv` binary |

## Session routine (PROGRESS.md enabled)

- **Clock-in:** read `PROGRESS.md` → `git log -3` + `git status` → pick up the single
  `Now (WIP = 1)` item (no automated test command exists yet, so this step is currently
  skipped honestly rather than faked).
- **Clock-out:** verify manually (F5 Extension Dev Host) → update `PROGRESS.md` (header
  commit hash + date, Feature-list state, `Now`) → commit.

## Doc-maintenance rules

- Update `docs/project-overview.md` when: architecture changes, new commands added, settings added/removed, Python deps change.
- Update `docs/domain-models.md` when: types in `src/skill/types.ts` change.
- Bump `Last updated` only in files whose content actually changed.
- Never edit `docs/QUICK_REFERENCE.md` or `docs/SKILL_USAGE.md` via doc-architect — those are user-maintained.

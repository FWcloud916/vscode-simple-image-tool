# Simple Image Tool — Progress

> **Last session:** 2026-02-15 · commit `6b7fc3a` · tests: not run

## Now (WIP = 1)

Establish verification gate (Feature list #1) — no automated test suite exists yet;
this blocks confidently declaring any other item `passing`.

## Feature list

| # | Behavior | Verify with | State |
|---|---|---|---|
| 1 | Establish verification gate — `vscode-test` smoke test asserting the 4 commands + chat participant register on activation | `TBD → becomes npm run test` | not_started |
| 2 | Context-menu commands: Convert, Resize, Matting | manual (F5 Extension Dev Host) | passing |
| 3 | Python env bootstrap via `uv` (lazy, first-use, Pillow + numpy) | manual (F5 Extension Dev Host) | passing |
| 4 | Interactive matting panel (Webview, click-to-pick color, tolerance/feather sliders) | manual (F5 Extension Dev Host) | passing |
| 5 | `@image-tool` GitHub Copilot chat participant (`/convert`, `/resize`, `/matting`) | manual (F5 Extension Dev Host) | passing |
| 6 | AI intent detection (VS Code LM API, gpt-5-mini) with regex fallback | manual (F5 Extension Dev Host) | passing |
| 7 | Configurable matting behavior (`preview`/`execute`/`ask` via `matting.autoExecute`) | manual (F5 Extension Dev Host) | passing |
| 8 | `enableAI` setting + Reset AI Permission command | manual (F5 Extension Dev Host) | passing |
| 9 | File reference extraction from chat context (`#file:`, drag-and-drop, history) | manual (F5 Extension Dev Host) | passing |
| 10 | Follow-up prompt suggestions after each chat operation | manual (F5 Extension Dev Host) | passing |
| 11 | Batch matting (multiple files in one operation) | manual (F5 Extension Dev Host) | not_started |
| 12 | Glob pattern file resolution (`resolveFiles()` currently returns `[]` for `*`) | manual (F5 Extension Dev Host) | not_started |
| 13 | Image query support ("what are the dimensions?") | manual (F5 Extension Dev Host) | not_started |
| 14 | `quality` parameter wired from `ConvertOperation.quality` to the Python script | manual (F5 Extension Dev Host) | not_started |

## Done

| Feature | Notes |
|---|---|
| Context-menu commands: Convert, Resize, Matting | Right-click in Explorer |
| Python env bootstrap via `uv` | Lazy, first-use, Pillow + numpy |
| Interactive matting panel (Webview) | Click-to-pick color, tolerance/feather sliders |
| `@image-tool` GitHub Copilot chat participant | `/convert`, `/resize`, `/matting` slash commands |
| AI intent detection (VS Code LM API, gpt-5-mini) | Falls back to regex |
| Configurable matting behavior (`preview`/`execute`/`ask`) | Via `matting.autoExecute` setting |
| `enableAI` setting + Reset AI Permission command | Lets user disable or re-request AI |
| File reference extraction from chat context | `#file:`, drag-and-drop, history refs |
| Follow-up prompt suggestions | After each chat operation |

## Blockers

none

## Next steps

| Item | Priority | Notes |
|---|---|---|
| Automated test suite | High | No tests exist — gate identified in docs; blocks confident refactoring |
| Batch matting (multiple files) | Medium | Currently processes one file; noted in SKILL_USAGE.md as limitation |
| Glob pattern file resolution | Medium | `resolveFiles()` detects `*` but returns `[]`; needs `workspace.findFiles` |
| Image query support ("what are the dimensions?") | Low | Noted in SKILL_USAGE.md future enhancements |
| `quality` parameter for convert | Low | Defined in `ConvertOperation.quality` but not wired to the Python script |
| Release v0.2.0 | — | CHANGELOG entry has TBD date; needs `vsce publish` |

## Decision log

| Date | Decision | Reason |
|---|---|---|
| 2026-07 | `docs/coding-style.md` skipped | No linter config present; tsconfig strict-mode only |
| 2026-02 | VS Code LM API, not OpenAI SDK | Reuses user's Copilot subscription; no API key needed |
| 2026-02 | Python via uv, not Sharp/Node | Pillow provides interactive matting features Sharp lacks |

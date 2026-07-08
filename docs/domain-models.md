# Simple Image Tool — Domain Models

> **Type:** Data model reference
> **Audience:** Developers and AI agents working on this codebase
> **Last updated:** 2026-07-09

---

All type definitions live in [`src/skill/types.ts`](../src/skill/types.ts).

## Operation hierarchy

```
ParsedOperation (discriminated union)
├── ConvertOperation   — format conversion
├── ResizeOperation    — dimension change
└── MattingOperation   — background color removal
```

Every operation carries a `files: vscode.Uri[]` list (the images to process) and a
`type` discriminant string used for narrowing.

## Type definitions

### ImageOperation (base)

```typescript
interface ImageOperation {
    type: 'convert' | 'resize' | 'matting';
    files: vscode.Uri[];
}
```

`files` may be empty when the user references a file via chat drag-and-drop; the
participant resolves them from `request.references` and `chatContext.history` after
parsing.

### ConvertOperation

```typescript
interface ConvertOperation extends ImageOperation {
    type: 'convert';
    targetFormat?: 'jpg' | 'png' | 'webp' | 'svg' | 'bmp' | 'tiff' | 'gif';
    quality?: number;   // defined but not yet passed to the Python script
}
```

`targetFormat` is optional — when absent, `extension.ts` shows a QuickPick format
selector.

### ResizeOperation

```typescript
interface ResizeOperation extends ImageOperation {
    type: 'resize';
    dimensions?: string;  // "WxH" | "Wx" | "xH" e.g. "800x600", "512x", "x256"
}
```

`dimensions` is optional — when absent, `extension.ts` shows an InputBox with the
current image size pre-filled.

### MattingOperation

```typescript
interface MattingOperation extends ImageOperation {
    type: 'matting';
    colorToRemove?: string;  // hex, e.g. "#FFFFFF"
    tolerance?: number;      // 0–100 (default 30 in extension.ts)
    feather?: number;        // 0–20 (default 5 in extension.ts)
}
```

`colorToRemove` is a hex string produced by `intentParser.ts` from a fixed color-name
map: `white → #FFFFFF`, `black → #000000`, `green → #00FF00`, `blue → #0000FF`,
`red → #FF0000`. Hex codes passed directly by the user are forwarded as-is.

### ParseResult

```typescript
interface ParseResult {
    success: boolean;
    operation?: ParsedOperation;
    error?: string;
}
```

Returned by `intentParser.parseIntentWithAI()`. On `success: false`, `error` carries a
user-facing message; `operation` is absent. On `success: true`, `operation` is always
set.

### MattingOptions (extension.ts local type)

```typescript
interface MattingOptions {
    initialColors?: string[];   // pre-selected hex colors for the Webview panel
    tolerance?: number;
    feather?: number;
    executeDirectly?: boolean;  // true → skip preview panel, run Python directly
}
```

This type is inlined in `extension.ts` (not exported from `types.ts`). It is the
bridge between `CommandExecutor` and the `imageMatting` command handler.

## Intent parsing pipeline

```
User prompt (string)
    │
    ▼
parseIntentWithAI(prompt, workspaceRoot?)
    │
    ├─ [AI enabled + model available]
    │      LM API → JSON response → ParseResult
    │
    └─ [fallback]
           parseIntentWithRegex(prompt, workspaceRoot?)
               ├─ convert keywords  → parseConvertIntent()
               ├─ resize keywords   → parseResizeIntent()
               └─ background/matting keywords → parseMattingIntent()
                      │
                      └─ resolveFiles(filePath, workspaceRoot) → vscode.Uri[]

ParseResult.operation.files supplemented by:
    extractFilesFromRequest(request)   — drag-and-drop #file: references
    extractFilesFromContext(chatContext) — file refs from chat history turns
```

## File resolution

`resolveFiles()` in `intentParser.ts` tries paths in this order:

1. Absolute path (as-is)
2. Workspace-relative (`workspaceRoot + cleanPath`)

Glob patterns (`*`) are detected but return an empty array (not yet implemented).

## Python script contracts

Each script is called via `cp.execFile` and writes a JSON result to stdout:

```
{ "success": true, "output": "<absolute path to output file>", "width"?: N, "height"?: N }
{ "success": false, "error": "<message>" }
```

`resize_image.py` additionally returns `width` and `height` in the success response,
used in the VS Code notification.

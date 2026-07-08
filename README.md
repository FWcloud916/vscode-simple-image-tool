# Simple Image Tool

A lightweight VS Code extension for quick image editing — right-click any image in the Explorer to get started, or use the **`@image-tool`** chat participant in GitHub Copilot.

## Features

### 🤖 Chat Participant

Use natural language with `@image-tool` in GitHub Copilot Chat:

```
@image-tool convert logo.png to webp
@image-tool resize icon.png to 512x512
@image-tool remove white background from photo.jpg
```

**Features:**
- 🧠 **AI-powered intent detection**: Uses GPT-5 mini to understand natural language variations
  - Requires GitHub Copilot access permission
  - Automatically falls back to pattern-based parsing if permission is denied or Copilot is unavailable
- 🚀 **Smart automation**: Converts and resizes execute instantly when parameters are provided
- 🎨 **Interactive matting**: Configurable behavior — preview, auto-execute, or ask each time
- 📁 **Flexible file references**: Use filenames, paths, or drag & drop files into chat
- 💬 **Natural commands**: Understands synonyms and flexible phrasing

[Learn more about the chat participant →](./docs/SKILL_USAGE.md)

### Convert Image Format

Right-click an image file and convert between **JPG**, **PNG**, **WebP**, and **SVG**.

### Resize Image

Right-click an image file and enter a new size:

- `800x600` — exact dimensions
- `512x` — set width, auto-calculate height
- `x256` — set height, auto-calculate width

### Image Matting

Remove background colors interactively or via chat:

**Interactive Panel** (right-click image):
1. Click on the image to pick colors you want to remove.
2. Adjust **Tolerance** and **Feather** sliders.
3. Click **Apply Matting** and save the result as PNG.

**Chat Participant**:
```
@image-tool remove white background from logo.png
@image-tool remove background from photo.jpg
```

Configure behavior via `simple-image-tool.matting.autoExecute` setting:
- **`preview`** (default) — Always open preview panel for quality control
- **`execute`** — Auto-execute when color is specified via chat
- **`ask`** — Prompt whether to preview or execute each time

## Requirements

- [uv](https://docs.astral.sh/uv/) — a fast Python package manager.
  Python dependencies (Pillow, numpy) are installed automatically on first use.
- **GitHub Copilot** (optional) — Enables AI-powered natural language understanding in chat participant. Extension works without Copilot using pattern-based intent parsing.

## Extension Settings

| Setting | Default | Description |
|---|---|---|
| `simple-image-tool.uvPath` | `uv` | Path to the `uv` executable |
| `simple-image-tool.enableAI` | `true` | Enable AI-powered intent detection using GitHub Copilot (requires permission). Disable to always use pattern-based parsing. |
| `simple-image-tool.matting.autoExecute` | `preview` | Background removal behavior when using chat participant: `preview` (always show preview panel), `execute` (auto-execute when color specified), or `ask` (prompt each time) |

**Reset AI Permission:** Run command "Simple Image Tool: Reset AI Permission" from Command Palette (Ctrl+Shift+P / Cmd+Shift+P) to re-enable AI or trigger a new permission request.

## Agent Skill

This extension's image processing scripts are also available as a standalone [Agent Skill](https://agentskills.io) — an open format that lets AI coding agents (Claude Code, Cursor, Gemini CLI, etc.) convert, resize, and remove backgrounds from images without VS Code.

**Repository:** [FWcloud916/skill-simple-image-tool](https://github.com/FWcloud916/skill-simple-image-tool)

## Documentation

| Doc | What it covers |
|---|---|
| [docs/project-overview.md](docs/project-overview.md) | Architecture, directory map, data flow, integrations, build/release |
| [docs/domain-models.md](docs/domain-models.md) | Operation type definitions, intent-parsing pipeline, Python script contracts |
| [docs/SKILL_USAGE.md](docs/SKILL_USAGE.md) | Chat participant usage guide |
| [docs/QUICK_REFERENCE.md](docs/QUICK_REFERENCE.md) | Command syntax reference |

## Contributing / Agents

See [AGENTS.md](AGENTS.md) for architecture orientation, build commands, and hard constraints before making changes.

## License

[MIT](LICENSE)

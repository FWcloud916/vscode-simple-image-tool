# Simple Image Tool

A lightweight VS Code extension for quick image editing — right-click any image in the Explorer to get started, or use the **`@image-tool`** chat participant in GitHub Copilot.

## Features

### 🤖 Chat Participant (NEW!)

Use natural language with `@image-tool` in GitHub Copilot Chat:

```
@image-tool convert logo.png to webp
@image-tool resize icon.png to 512x512
@image-tool remove white background from photo.jpg
```

[Learn more about the chat participant →](./docs/SKILL_USAGE.md)

### Convert Image Format

Right-click an image file and convert between **JPG**, **PNG**, **WebP**, and **SVG**.

### Resize Image

Right-click an image file and enter a new size:

- `800x600` — exact dimensions
- `512x` — set width, auto-calculate height
- `x256` — set height, auto-calculate width

### Image Matting

Open an interactive panel to remove background colors:

1. Click on the image to pick colors you want to remove.
2. Adjust **Tolerance** and **Feather** sliders.
3. Click **Apply Matting** and save the result as PNG.

## Requirements

- [uv](https://docs.astral.sh/uv/) — a fast Python package manager.
  Python dependencies (Pillow, numpy) are installed automatically on first use.

## Extension Settings

| Setting | Default | Description |
|---|---|---|
| `simple-image-tool.uvPath` | `uv` | Path to the `uv` executable |

## License

[MIT](LICENSE)

# Simple Image Tool - Chat Participant Skill

## Overview

The Simple Image Tool now includes a GitHub Copilot Chat participant (`@image-tool`) that lets you perform image operations through natural language commands.

## Usage

Open GitHub Copilot Chat (Ctrl+Alt+I / Cmd+Alt+I) and use `@image-tool` followed by your command.

### Convert Image Format

Convert images between JPG, PNG, WebP, SVG, BMP, TIFF, and GIF formats.

```
@image-tool convert logo.png to webp
@image-tool change icon.jpg to png format
@image-tool transform banner.webp to jpg
```

### Resize Images

Resize images with exact dimensions or maintain aspect ratio.

```
@image-tool resize avatar.png to 256x256
@image-tool resize banner.jpg to 1920x (auto height)
@image-tool resize thumbnail.png to x128 (auto width)
```

### Remove Background

Open the interactive matting panel to remove background colors.

```
@image-tool remove white background from logo.png
@image-tool remove background from product.jpg
@image-tool remove green background from photo.png with tolerance 30
```

## Features

- **Natural Language**: Use conversational commands instead of clicking through menus
- **Context Aware**: Reference files by dragging them into the chat
- **Follow-ups**: Get suggested next actions after each operation
- **Progress Feedback**: See real-time status of operations

## File References

You can specify files in multiple ways:

1. **By name**: `convert logo.png to webp`
2. **Workspace-relative**: `convert assets/icon.png to svg`
3. **Drag & drop**: Drag an image file into the chat and reference it

## Examples

### Quick Format Conversion
```
User: @image-tool convert screenshot.png to webp
Assistant: Converting 1 file to WEBP...
            🔄 screenshot.png → queued for conversion
            ---
            ✅ 1 succeeded, ❌ 0 failed
```

### Batch Resize
```
User: @image-tool resize icon.png to 512x512
Assistant: Resizing 1 file to 512x512...
            🔄 icon.png → queued for resize
            ---
            ✅ 1 succeeded, ❌ 0 failed
```

### Background Removal
```
User: @image-tool remove white background from badge.png
Assistant: Opening matting panel for badge.png...
            🎨 Target color: #FFFFFF
            ✅ Matting panel opened. Adjust settings and click Apply Matting to save.
```

## Supported Commands

| Operation | Syntax | Example |
|-----------|--------|---------|
| Convert | `convert <file> to <format>` | `convert logo.png to webp` |
| Resize | `resize <file> to <dimensions>` | `resize icon.png to 512x512` |
| Matting | `remove [color] background from <file>` | `remove white background from logo.png` |

### Dimension Formats

- `WxH` - Exact dimensions (e.g., `800x600`)
- `Wx` - Set width, auto-calculate height (e.g., `512x`)
- `xH` - Set height, auto-calculate width (e.g., `x256`)

### Supported Formats

JPG, JPEG, PNG, WebP, SVG, BMP, TIFF, GIF

### Color Names for Matting

- white → #FFFFFF
- black → #000000
- green → #00FF00
- blue → #0000FF
- red → #FF0000

Or use hex codes directly: `#FF0000`

## Limitations

- Some operations may still show interactive prompts (format picker, dimension input)
- Batch operations are queued but may require user interaction
- Image matting requires manual adjustment in the panel

## Future Enhancements

- Fully automated batch processing
- Image analysis queries ("what are the dimensions?")
- Direct parameter specification without UI prompts
- Smart format recommendations
- Optimization commands

## Troubleshooting

**Chat participant not appearing?**
- Ensure you have GitHub Copilot installed and activated
- Check that the extension is enabled in VS Code
- Try reloading the window (Ctrl+R / Cmd+R)

**Commands not working?**
- Verify the file path is correct
- Ensure the file is an image format (jpg, png, webp, etc.)
- Check the output panel for error messages

**Need help?**
Type `@image-tool help` in Copilot Chat for examples and guidance.

## Feedback

Found a bug or have a feature request? Open an issue on [GitHub](https://github.com/FWcloud916/vscode-simple-image-tool/issues).

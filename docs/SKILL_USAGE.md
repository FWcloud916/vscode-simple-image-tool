# Simple Image Tool - Chat Participant Skill

## Overview

The Simple Image Tool now includes a GitHub Copilot Chat participant (`@image-tool`) that lets you perform image operations through natural language commands.

**AI-Powered Intent Detection:**
- Uses GPT-5 mini via VS Code Language Model API to understand natural language
- Requires GitHub Copilot access permission for AI features
- Automatically falls back to pattern-based parsing if Copilot is unavailable or permission is denied
- Works reliably in all scenarios with or without AI
- Can be disabled via `simple-image-tool.enableAI` setting
- Use "Simple Image Tool: Reset AI Permission" command to re-enable AI or request permission again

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

Open the interactive matting preview panel with pre-selected colors and settings.

```
@image-tool remove white background from logo.png
@image-tool remove background from product.jpg
@image-tool remove green background from photo.png with tolerance 30
```

**How it works:**
- Opens an interactive preview panel
- Pre-selects the specified color (if provided)
- Allows you to adjust tolerance and feather settings
- Preview the result in real-time
- Click "Apply Matting" to save when satisfied

## Features

- **AI-Powered Understanding**: Uses GPT-5 mini to comprehend natural language variations and synonyms (requires Copilot permission)
- **Reliable Fallback**: Automatically switches to pattern-based parsing when AI is unavailable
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

- Convert and resize operations may show interactive prompts when parameters are missing
- Image matting always opens a preview panel for quality control and fine-tuning
- Batch matting operations are not supported (one file at a time)
- Some operations require manual confirmation for safety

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

**AI intent detection not working?**
- Verify GitHub Copilot is active and you've granted access permission
- Extension automatically uses pattern-based parsing as fallback
- All commands still work without AI, just require more precise syntax
- **To re-enable AI or request permission again:**
  1. Open Command Palette (Ctrl+Shift+P / Cmd+Shift+P)
  2. Run "Simple Image Tool: Reset AI Permission"
  3. Try your chat command again
- **To disable AI permanently:**
  - Set `simple-image-tool.enableAI` to `false` in settings

**Commands not working?**
- Verify the file path is correct
- Ensure the file is an image format (jpg, png, webp, etc.)
- Check the output panel for error messages

**Need help?**
Type `@image-tool help` in Copilot Chat for examples and guidance.

## Feedback

Found a bug or have a feature request? Open an issue on [GitHub](https://github.com/FWcloud916/vscode-simple-image-tool/issues).

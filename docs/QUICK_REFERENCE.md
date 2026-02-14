# @image-tool Quick Reference

## Syntax Patterns

### Convert
```
@image-tool convert <file> to <format>
@image-tool change <file> to <format> format
@image-tool transform <file> to <format>
```

**Formats**: jpg, jpeg, png, webp, svg, bmp, tiff, gif

**Examples**:
- `@image-tool convert logo.png to webp`
- `@image-tool change icon.jpg to png`

---

### Resize
```
@image-tool resize <file> to <dimensions>
@image-tool resize <file> to <width>x<height>
```

**Dimension Formats**:
- `WxH` - Exact: `800x600`
- `Wx` - Width only: `512x` (auto height)
- `xH` - Height only: `x256` (auto width)

**Examples**:
- `@image-tool resize avatar.png to 256x256`
- `@image-tool resize banner.jpg to 1920x`
- `@image-tool resize thumb.png to x128`

---

### Remove Background
```
@image-tool remove background from <file>
@image-tool remove <color> background from <file>
@image-tool remove background from <file> with tolerance <value>
```

**Colors**: white, black, green, blue, red, or hex codes (#FFFFFF)

**Behavior**: Opens an interactive preview panel where you can:
- Adjust tolerance and feather settings
- Preview the matting result in real-time
- Click "Apply Matting" to save the result

**Examples**:
- `@image-tool remove white background from logo.png`
- `@image-tool remove background from product.jpg`
- `@image-tool remove green background from photo.png with tolerance 30`

---

## File References

1. **Filename only**: `logo.png` (searches workspace)
2. **Relative path**: `assets/icon.png`
3. **Absolute path**: `/path/to/image.jpg`
4. **Drag & drop**: Drag file into chat

---

## Tips

- Use follow-up suggestions for quick re-processing
- Matting operations open an interactive panel for fine-tuning
- Some operations may show picker dialogs (normal behavior)
- Check the Output panel for detailed logs

---

## Troubleshooting

| Issue | Solution |
|-------|----------|
| "Could not find file" | Use full path or drag file into chat |
| "Could not understand operation" | Check syntax examples above |
| No response | Ensure GitHub Copilot is active |
| Extension not found | Install and reload VS Code |

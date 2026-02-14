# Changelog

All notable changes to **Simple Image Tool** will be documented in this file.

## [0.2.0] - TBD

### Added

- **🤖 GitHub Copilot Chat Participant** — Use `@image-tool` in Copilot Chat for natural language image operations
  - Convert formats: `@image-tool convert logo.png to webp`
  - Resize images: `@image-tool resize icon.png to 512x512`
  - Remove backgrounds: `@image-tool remove white background from photo.jpg`
- **Smart Automation** — All tools (convert, resize, matting) accept parameters from chat and execute automatically
  - When parameters are provided: Instant execution without UI prompts
  - When parameters are missing: Interactive UI prompts for user input
- **Configurable Matting Behavior** — New VS Code setting `simple-image-tool.matting.autoExecute`:
  - `preview` (default): Always open preview panel for adjustment before saving
  - `execute`: Auto-execute when color is specified in chat
  - `ask`: Show QuickPick to choose between preview or execute each time
- Intent parser for natural language understanding
- File reference support via `#file:` syntax in chat
- Follow-up suggestions for quick re-processing
- Comprehensive documentation and quick reference guide

## [0.1.0] - 2026-02-13

### Added

- **Convert Image Format** — right-click an image in Explorer to convert between JPG, PNG, WebP, and SVG.
- **Resize Image** — right-click to resize with flexible WxH, Wx, or xH input.
- **Image Matting** — interactive color-picker panel with tolerance & feather controls to remove background colors.
- Automatic Python environment setup via [uv](https://docs.astral.sh/uv/).

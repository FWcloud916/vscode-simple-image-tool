import * as vscode from 'vscode';
import * as path from 'path';
import { ParseResult, ConvertOperation, ResizeOperation, MattingOperation } from './types';

const IMAGE_EXTENSIONS = /\.(jpg|jpeg|png|webp|svg|bmp|tiff|gif)$/i;

/**
 * Parse user intent from natural language prompt using AI
 */
export async function parseIntentWithAI(prompt: string, workspaceRoot?: string): Promise<ParseResult> {
    try {
        // Check if AI is enabled in settings
        const config = vscode.workspace.getConfiguration('simple-image-tool');
        const enableAI = config.get<boolean>('enableAI', true);

        if (!enableAI) {
            // AI disabled, use regex fallback
            return parseIntentWithRegex(prompt, workspaceRoot);
        }

        // Try to use Language Model API for intelligent intent detection
        const models = await vscode.lm.selectChatModels({ family: 'gpt-5-mini' });
        if (models.length === 0) {
            // Fallback to regex-based parsing
            return parseIntentWithRegex(prompt, workspaceRoot);
        }

        const model = models[0];
        const systemPrompt = `You are an image processing assistant. Analyze user requests and determine the operation type and parameters.

Available operations:
1. **convert** - Convert image format (e.g., "convert logo.png to webp", "to png")
   - targetFormat: jpg, jpeg, png, webp, svg, bmp, tiff, gif (optional if user doesn't specify)
   - fileName: file name mentioned (optional if from reference)

2. **resize** - Resize image dimensions (e.g., "resize icon.png to 512x512", "resize to 800x")
   - dimensions: WxH, Wx, or xH format (optional if user doesn't specify)
   - fileName: file name mentioned (optional if from reference)

3. **matting** - Remove background color (e.g., "remove white background from photo.jpg", "remove background")
   - color: white, black, green, blue, red (optional)
   - fileName: file name mentioned (optional if from reference)

Respond ONLY with valid JSON in this format:
{
  "operation": "convert" | "resize" | "matting",
  "targetFormat": "png" (optional, only for convert),
  "dimensions": "512x512" (optional, only for resize),
  "color": "white" (optional, only for matting),
  "fileName": "example.png" (optional)
}

If the request is ambiguous or not an image operation, respond with:
{ "error": "description of the issue" }`;

        const messages = [
            vscode.LanguageModelChatMessage.User(systemPrompt),
            vscode.LanguageModelChatMessage.User(prompt)
        ];

        const response = await model.sendRequest(messages, {}, new vscode.CancellationTokenSource().token);

        let aiResponse = '';
        for await (const chunk of response.text) {
            aiResponse += chunk;
        }

        // Parse AI response
        const jsonMatch = aiResponse.match(/\{[\s\S]*\}/);
        if (!jsonMatch) {
            // Fallback to regex if AI response is invalid
            return parseIntentWithRegex(prompt, workspaceRoot);
        }

        const parsed = JSON.parse(jsonMatch[0]);

        if (parsed.error) {
            return {
                success: false,
                error: parsed.error
            };
        }

        // Convert AI response to ParseResult
        const fileName = parsed.fileName;
        const files = fileName ? resolveFiles(fileName, workspaceRoot) : [];

        switch (parsed.operation) {
            case 'convert': {
                const operation: ConvertOperation = {
                    type: 'convert',
                    files,
                    targetFormat: parsed.targetFormat?.toLowerCase()
                };
                return { success: true, operation };
            }

            case 'resize': {
                const operation: ResizeOperation = {
                    type: 'resize',
                    files,
                    dimensions: parsed.dimensions?.toLowerCase()
                };
                return { success: true, operation };
            }

            case 'matting': {
                const colorMap: Record<string, string> = {
                    'white': '#FFFFFF',
                    'black': '#000000',
                    'green': '#00FF00',
                    'blue': '#0000FF',
                    'red': '#FF0000'
                };

                const colorName = parsed.color?.toLowerCase();
                const operation: MattingOperation = {
                    type: 'matting',
                    files,
                    colorToRemove: colorName ? colorMap[colorName] : undefined
                };
                return { success: true, operation };
            }

            default:
                return {
                    success: false,
                    error: 'Could not understand the operation. Try: "convert X to Y", "resize X to WxH", or "remove background from X"'
                };
        }

    } catch (error) {
        console.error('AI intent parsing failed:', error);
        // Fallback to regex-based parsing
        return parseIntentWithRegex(prompt, workspaceRoot);
    }
}

/**
 * Parse user intent from natural language prompt using regex patterns (fallback)
 */
export function parseIntentWithRegex(prompt: string, workspaceRoot?: string): ParseResult {
    const lower = prompt.toLowerCase().trim();

    // Convert operation
    if (lower.includes('convert') || lower.includes('change') || lower.includes('transform')) {
        return parseConvertIntent(prompt, workspaceRoot);
    }

    // Resize operation
    if (lower.includes('resize') || lower.includes('scale') || lower.includes('dimensions')) {
        return parseResizeIntent(prompt, workspaceRoot);
    }

    // Matting/background removal operation
    if (/remove\s+(\w+\s+)?background/.test(lower) || lower.includes('matting') ||
        lower.includes('strip background') || lower.includes('remove color')) {
        return parseMattingIntent(prompt, workspaceRoot);
    }

    // Simplified "X to format" pattern (when file is from reference)
    if (/\s+to\s+(jpg|jpeg|png|webp|svg|bmp|tiff|gif)\b/i.test(lower)) {
        return parseConvertIntent(prompt, workspaceRoot);
    }

    return {
        success: false,
        error: 'Could not understand the operation. Try: "convert X to Y", "resize X to WxH", or "remove background from X"'
    };
}

/**
 * Parse user intent - tries AI first, falls back to regex
 * @deprecated Use parseIntentWithAI directly for async support
 */
export function parseIntent(prompt: string, workspaceRoot?: string): ParseResult {
    // This is a synchronous wrapper for backward compatibility
    // New code should use parseIntentWithAI instead
    return parseIntentWithRegex(prompt, workspaceRoot);
}

function parseConvertIntent(prompt: string, workspaceRoot?: string): ParseResult {
    // Patterns:
    // 1. "convert to webp" (file from reference)
    // 2. "convert logo.png to webp"
    // 3. "logo.png to webp" (simplified format)
    // 4. "to webp" (file from reference, ultra-simplified)
    const formatOnly = prompt.match(/(?:convert|change|transform)\s+to\s+(\w+)/i);
    const withFile = prompt.match(/(?:convert|change|transform)\s+(.+?)\s+to\s+(\w+)/i);
    const simplifiedWithFile = prompt.match(/^(.+?)\s+to\s+(\w+)$/i);
    const ultraSimplified = prompt.match(/^to\s+(\w+)$/i);

    const targetFormat = (
        formatOnly?.[1] ||
        withFile?.[2] ||
        simplifiedWithFile?.[2] ||
        ultraSimplified?.[1]
    )?.toLowerCase();

    // If targetFormat is provided, validate it
    if (targetFormat) {
        const validFormats = ['jpg', 'jpeg', 'png', 'webp', 'svg', 'bmp', 'tiff', 'gif'];
        if (!validFormats.includes(targetFormat)) {
            return {
                success: false,
                error: `Unsupported format "${targetFormat}". Valid formats: ${validFormats.join(', ')}`
            };
        }
    }

    // File path is optional — may come from chat references
    let filePath: string | undefined;
    if (formatOnly || ultraSimplified) {
        filePath = undefined;
    } else if (withFile) {
        filePath = withFile[1]?.trim();
    } else if (simplifiedWithFile) {
        filePath = simplifiedWithFile[1]?.trim();
    }

    const files = filePath ? resolveFiles(filePath, workspaceRoot) : [];

    const operation: ConvertOperation = {
        type: 'convert',
        files,
        targetFormat: targetFormat as any
    };

    return { success: true, operation };
}

function parseResizeIntent(prompt: string, workspaceRoot?: string): ParseResult {
    // Patterns:
    // 1. "resize to 512x512" (file from reference, with dimensions)
    // 2. "resize logo.png to 512x512" (with file and dimensions)
    // 3. "resize #file:logo.png" (file from reference, no dimensions - will prompt)
    const dimOnly = prompt.match(/resize\s+to\s+(\d*x\d+|\d+x\d*)/i);
    const withFile = prompt.match(/resize\s+(.+?)\s+to\s+(\d*x\d+|\d+x\d*)/i);
    const noParams = prompt.match(/^resize$/i);

    const dimensions = (dimOnly ? dimOnly[1] : withFile?.[2])?.toLowerCase();

    // If dimensions are provided, validate them
    if (dimensions) {
        const dimMatch = dimensions.match(/^(\d*)x(\d*)$/);
        if (!dimMatch) {
            return {
                success: false,
                error: 'Invalid dimensions. Use format: WxH (800x600), Wx (512x), or xH (x256)'
            };
        }

        const [, w, h] = dimMatch;
        if (!w && !h) {
            return {
                success: false,
                error: 'At least one dimension (width or height) must be specified'
            };
        }
    }

    const filePath = (dimOnly || noParams) ? undefined : withFile?.[1]?.trim();
    const files = filePath ? resolveFiles(filePath, workspaceRoot) : [];

    const operation: ResizeOperation = {
        type: 'resize',
        files,
        dimensions
    };

    return { success: true, operation };
}

function parseMattingIntent(prompt: string, workspaceRoot?: string): ParseResult {
    // "remove white background" (file from reference) or "remove white background from X"
    const withFile = prompt.match(/remove\s+(?:(\w+)\s+)?background\s+from\s+(.+?)(?:\s+with\s+tolerance\s+(\d+))?$/i);
    const noFile = prompt.match(/remove\s+(?:(\w+)\s+)?background(?:\s+from)?(?:\s+with\s+tolerance\s+(\d+))?$/i);

    const match = withFile || noFile;
    if (!match) {
        return {
            success: false,
            error: 'Format: "remove background from <file>" or "remove <color> background from <file>"'
        };
    }

    const colorMap: Record<string, string> = {
        'white': '#FFFFFF',
        'black': '#000000',
        'green': '#00FF00',
        'blue': '#0000FF',
        'red': '#FF0000'
    };

    let colorName: string | undefined;
    let filePath: string | undefined;
    let tolerance: number | undefined;

    if (withFile) {
        colorName = withFile[1]?.toLowerCase();
        filePath = withFile[2]?.trim();
        tolerance = withFile[3] ? parseInt(withFile[3]) : undefined;
    } else if (noFile) {
        colorName = noFile[1]?.toLowerCase();
        tolerance = noFile[2] ? parseInt(noFile[2]) : undefined;
    }

    const files = filePath ? resolveFiles(filePath, workspaceRoot) : [];

    const operation: MattingOperation = {
        type: 'matting',
        files,
        colorToRemove: colorName ? colorMap[colorName] : undefined,
        tolerance
    };

    return { success: true, operation };
}

/**
 * Resolve file paths to URIs
 * Supports:
 * - Absolute paths
 * - Workspace-relative paths
 * - Glob patterns (e.g., "*.png", "images/*.jpg")
 */
function resolveFiles(filePath: string, workspaceRoot?: string): vscode.Uri[] {
    const files: vscode.Uri[] = [];

    // Handle glob patterns
    if (filePath.includes('*')) {
        // For now, return empty - would need workspace.findFiles for full implementation
        return files;
    }

    // Clean up path
    const cleanPath = filePath.replace(/['"]/g, '').trim();

    // Try as absolute path first
    try {
        const uri = vscode.Uri.file(cleanPath);
        if (require('fs').existsSync(uri.fsPath)) {
            files.push(uri);
            return files;
        }
    } catch {}

    // Try workspace-relative
    if (workspaceRoot) {
        try {
            const fullPath = path.join(workspaceRoot, cleanPath);
            const uri = vscode.Uri.file(fullPath);
            if (require('fs').existsSync(uri.fsPath)) {
                files.push(uri);
                return files;
            }
        } catch {}
    }

    return files;
}

/**
 * Extract file references from the current chat request
 */
export function extractFilesFromRequest(
    request: vscode.ChatRequest
): vscode.Uri[] {
    const files: vscode.Uri[] = [];

    for (const ref of request.references) {
        if (ref.value instanceof vscode.Uri) {
            const uri = ref.value;
            if (IMAGE_EXTENSIONS.test(uri.fsPath)) {
                files.push(uri);
            }
        } else if (ref.value instanceof vscode.Location) {
            const uri = ref.value.uri;
            if (IMAGE_EXTENSIONS.test(uri.fsPath)) {
                files.push(uri);
            }
        }
    }

    return files;
}

/**
 * Extract file references from chat context
 */
export function extractFilesFromContext(
    context: vscode.ChatContext
): vscode.Uri[] {
    const files: vscode.Uri[] = [];

    // Check for file references in the chat history
    for (const turn of context.history) {
        if (turn instanceof vscode.ChatRequestTurn) {
            // Look for file references in the request
            for (const ref of turn.references) {
                if (ref.value instanceof vscode.Uri) {
                    const uri = ref.value;
                    if (IMAGE_EXTENSIONS.test(uri.fsPath)) {
                        files.push(uri);
                    }
                }
            }
        }
    }

    return files;
}

import * as vscode from 'vscode';
import * as cp from 'child_process';
import * as path from 'path';
import { MattingPanel, MattingOptions } from './mattingPanel';
import { ensurePythonEnv } from './uvRunner';
import { registerChatParticipant } from './skill/chatParticipant';

function getScriptPath(context: vscode.ExtensionContext, script: string): string {
    return path.join(context.extensionPath, 'python', script);
}

export function activate(context: vscode.ExtensionContext) {
    // Resolved lazily on first use, then cached
    let pythonPathPromise: Promise<string> | undefined;

    function getPython(): Promise<string> {
        if (!pythonPathPromise) {
            pythonPathPromise = ensurePythonEnv(context);
        }
        return pythonPathPromise;
    }

    // ── Convert Image Command ──
    const convertDisposable = vscode.commands.registerCommand(
        'simple-image-tool.convertImage',
        async (uri?: vscode.Uri, targetFormat?: string) => {
            if (!uri) {
                vscode.window.showErrorMessage('Please right-click an image file in the Explorer.');
                return;
            }

            let format = targetFormat?.toLowerCase();

            // If no format provided, show picker
            if (!format) {
                const inputExt = path.extname(uri.fsPath).toLowerCase().slice(1);
                const allFormats = ['jpg', 'png', 'webp', 'svg'];
                const targetFormats = allFormats.filter(f => {
                    if (f === inputExt) { return false; }
                    if (f === 'jpg' && inputExt === 'jpeg') { return false; }
                    return true;
                });

                const selected = await vscode.window.showQuickPick(
                    targetFormats.map(f => ({
                        label: f.toUpperCase(),
                        description:
                            f === 'svg' && inputExt !== 'svg'
                                ? '(embedded raster in SVG wrapper)'
                                : undefined,
                        format: f,
                    })),
                    { placeHolder: `Convert ${path.basename(uri.fsPath)} to…` }
                );

                if (!selected) { return; }
                format = (selected as any).format;
            }

            // Validate format
            if (!format) {
                vscode.window.showErrorMessage('No format specified.');
                return;
            }

            const validFormats = ['jpg', 'jpeg', 'png', 'webp', 'svg', 'bmp', 'tiff', 'gif'];
            if (!validFormats.includes(format)) {
                vscode.window.showErrorMessage(`Unsupported format: ${format}`);
                return;
            }

            // At this point format is definitely a string (passed both checks above)
            const finalFormat = format as string;

            let pythonPath: string;
            try {
                pythonPath = await getPython();
            } catch {
                return;
            }

            const scriptPath = getScriptPath(context, 'convert_image.py');

            await vscode.window.withProgress(
                {
                    location: vscode.ProgressLocation.Notification,
                    title: `Converting to ${finalFormat.toUpperCase()}…`,
                    cancellable: false,
                },
                () =>
                    new Promise<void>((resolve) => {
                        cp.execFile(
                            pythonPath,
                            [scriptPath, uri!.fsPath, finalFormat],
                            { timeout: 60_000 },
                            (error: cp.ExecFileException | null, stdout: string, stderr: string) => {
                                if (error) {
                                    vscode.window.showErrorMessage(
                                        `Conversion failed: ${stderr || error.message}`
                                    );
                                    resolve();
                                    return;
                                }
                                try {
                                    const result = JSON.parse(stdout.trim());
                                    if (result.success) {
                                        vscode.window.showInformationMessage(
                                            `Converted → ${path.basename(result.output)}`
                                        );
                                    } else {
                                        vscode.window.showErrorMessage(
                                            `Conversion failed: ${result.error}`
                                        );
                                    }
                                } catch {
                                    vscode.window.showErrorMessage(
                                        `Unexpected output: ${stdout.substring(0, 200)}`
                                    );
                                }
                                resolve();
                            }
                        );
                    })
            );
        }
    );

    // ── Image Matting Command ──
    const mattingDisposable = vscode.commands.registerCommand(
        'simple-image-tool.imageMatting',
        async (uri?: vscode.Uri, options?: MattingOptions) => {
            if (!uri) {
                vscode.window.showErrorMessage('Please right-click an image file in the Explorer.');
                return;
            }

            let pythonPath: string;
            try {
                pythonPath = await getPython();
            } catch {
                return;
            }

            // Execute directly only if explicitly requested, otherwise open preview panel
            if (options?.executeDirectly === true && options?.initialColors && options.initialColors.length > 0) {
                const scriptPath = getScriptPath(context, 'image_matting.py');
                const colors = options.initialColors.join(',');
                const tolerance = options.tolerance ?? 30;
                const feather = options.feather ?? 5;

                await vscode.window.withProgress(
                    {
                        location: vscode.ProgressLocation.Notification,
                        title: 'Applying matting…',
                        cancellable: false,
                    },
                    () =>
                        new Promise<void>((resolve) => {
                            const stem = path.basename(uri!.fsPath, path.extname(uri!.fsPath));
                            const outputPath = path.join(path.dirname(uri!.fsPath), stem + '_matted.png');

                            cp.execFile(
                                pythonPath,
                                [scriptPath, uri!.fsPath, colors, String(tolerance), String(feather), outputPath],
                                { timeout: 60_000, maxBuffer: 100 * 1024 * 1024 },
                                (error, stdout, stderr) => {
                                    if (error) {
                                        vscode.window.showErrorMessage(
                                            `Matting failed: ${stderr || error.message}`
                                        );
                                        resolve();
                                        return;
                                    }
                                    try {
                                        const result = JSON.parse(stdout.trim());
                                        if (result.success) {
                                            vscode.window.showInformationMessage(
                                                `Matted → ${path.basename(result.output)}`
                                            );
                                        } else {
                                            vscode.window.showErrorMessage(
                                                `Matting failed: ${result.error}`
                                            );
                                        }
                                    } catch {
                                        vscode.window.showErrorMessage(
                                            `Unexpected output: ${stdout.substring(0, 200)}`
                                        );
                                    }
                                    resolve();
                                }
                            );
                        })
                );
            } else {
                // Default: open interactive preview panel (with or without initial colors)
                MattingPanel.createOrShow(context, uri, pythonPath, options);
            }
        }
    );

    // ── Resize Image Command ──
    const resizeDisposable = vscode.commands.registerCommand(
        'simple-image-tool.resizeImage',
        async (uri?: vscode.Uri, dimensions?: string) => {
            if (!uri) {
                vscode.window.showErrorMessage('Please right-click an image file in the Explorer.');
                return;
            }

            // Read original dimensions first
            let pythonPath: string;
            try {
                pythonPath = await getPython();
            } catch {
                return;
            }

            // Get original image size via Python
            const sizeScript = `import json; from PIL import Image; img=Image.open(r"${uri.fsPath.replace(/\\/g, '\\\\')}"); print(json.dumps({"w":img.size[0],"h":img.size[1]}))`;
            const origSize = await new Promise<{ w: number; h: number } | null>((resolve) => {
                cp.execFile(pythonPath, ['-c', sizeScript], { timeout: 10_000 }, (err, stdout) => {
                    if (err) { resolve(null); return; }
                    try { resolve(JSON.parse(stdout.trim())); } catch { resolve(null); }
                });
            });

            if (!origSize) {
                vscode.window.showErrorMessage('Failed to read image dimensions.');
                return;
            }

            let input = dimensions;

            // If no dimensions provided, show input box
            if (!input) {
                input = await vscode.window.showInputBox({
                    prompt: `Current size: ${origSize.w} × ${origSize.h}. Enter new size as WxH, W× (auto height), or ×H (auto width). e.g. 800x600, 512x, x256`,
                    placeHolder: `${origSize.w}x${origSize.h}`,
                    validateInput: (value) => {
                        const m = value.trim().match(/^(\d*)x(\d*)$/i);
                        if (!m) { return 'Format: WxH, Wx, or xH (e.g. 800x600, 512x, x256)'; }
                        const w = m[1] ? parseInt(m[1]) : 0;
                        const h = m[2] ? parseInt(m[2]) : 0;
                        if (w === 0 && h === 0) { return 'At least one dimension is required.'; }
                        if (w < 0 || h < 0) { return 'Dimensions must be positive.'; }
                        return undefined;
                    },
                });

                if (!input) { return; }
            }

            // Validate dimensions
            const m = input.trim().match(/^(\d*)x(\d*)$/i);
            if (!m) {
                vscode.window.showErrorMessage('Invalid dimensions format. Use: WxH, Wx, or xH');
                return;
            }
            const targetW = m[1] ? parseInt(m[1]) : 0;
            const targetH = m[2] ? parseInt(m[2]) : 0;
            if (targetW === 0 && targetH === 0) {
                vscode.window.showErrorMessage('At least one dimension is required.');
                return;
            }

            const scriptPath = getScriptPath(context, 'resize_image.py');

            await vscode.window.withProgress(
                {
                    location: vscode.ProgressLocation.Notification,
                    title: 'Resizing image…',
                    cancellable: false,
                },
                () =>
                    new Promise<void>((resolve) => {
                        cp.execFile(
                            pythonPath,
                            [scriptPath, uri!.fsPath, String(targetW), String(targetH)],
                            { timeout: 60_000 },
                            (error, stdout, stderr) => {
                                if (error) {
                                    vscode.window.showErrorMessage(
                                        `Resize failed: ${stderr || error.message}`
                                    );
                                    resolve();
                                    return;
                                }
                                try {
                                    const result = JSON.parse(stdout.trim());
                                    if (result.success) {
                                        vscode.window.showInformationMessage(
                                            `Resized → ${path.basename(result.output)} (${result.width}×${result.height})`
                                        );
                                    } else {
                                        vscode.window.showErrorMessage(
                                            `Resize failed: ${result.error}`
                                        );
                                    }
                                } catch {
                                    vscode.window.showErrorMessage(
                                        `Unexpected output: ${stdout.substring(0, 200)}`
                                    );
                                }
                                resolve();
                            }
                        );
                    })
            );
        }
    );

    context.subscriptions.push(convertDisposable, mattingDisposable, resizeDisposable);

    // ── Reset AI Permission Command ──
    const resetAIDisposable = vscode.commands.registerCommand(
        'simple-image-tool.resetAIPermission',
        async () => {
            const config = vscode.workspace.getConfiguration('simple-image-tool');
            const enableAI = config.get<boolean>('enableAI', true);

            if (!enableAI) {
                const enable = await vscode.window.showInformationMessage(
                    'AI-powered intent detection is currently disabled. Would you like to enable it?',
                    'Enable AI',
                    'Cancel'
                );
                if (enable === 'Enable AI') {
                    await config.update('enableAI', true, vscode.ConfigurationTarget.Global);
                    vscode.window.showInformationMessage('AI-powered intent detection enabled. Next chat command will request permission.');
                }
            } else {
                vscode.window.showInformationMessage(
                    'AI-powered intent detection is enabled. The next chat command will attempt to use GitHub Copilot and request permission if needed.',
                    'OK'
                );
            }
        }
    );

    context.subscriptions.push(resetAIDisposable);

    // ── Register Chat Participant ──
    registerChatParticipant(context);
}

export function deactivate() {}

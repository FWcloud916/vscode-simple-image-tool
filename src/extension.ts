import * as vscode from 'vscode';
import * as cp from 'child_process';
import * as path from 'path';
import { MattingPanel } from './mattingPanel';
import { ensurePythonEnv } from './uvRunner';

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
        async (uri?: vscode.Uri) => {
            if (!uri) {
                vscode.window.showErrorMessage('Please right-click an image file in the Explorer.');
                return;
            }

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
                    title: `Converting to ${selected.label}…`,
                    cancellable: false,
                },
                () =>
                    new Promise<void>((resolve) => {
                        cp.execFile(
                            pythonPath,
                            [scriptPath, uri!.fsPath, (selected as any).format],
                            { timeout: 60_000 },
                            (error, stdout, stderr) => {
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
        async (uri?: vscode.Uri) => {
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

            MattingPanel.createOrShow(context, uri, pythonPath);
        }
    );

    // ── Resize Image Command ──
    const resizeDisposable = vscode.commands.registerCommand(
        'simple-image-tool.resizeImage',
        async (uri?: vscode.Uri) => {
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

            const input = await vscode.window.showInputBox({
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

            const m = input.trim().match(/^(\d*)x(\d*)$/i)!;
            const targetW = m[1] ? parseInt(m[1]) : 0;
            const targetH = m[2] ? parseInt(m[2]) : 0;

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
}

export function deactivate() {}

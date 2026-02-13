import * as vscode from 'vscode';
import * as cp from 'child_process';
import * as path from 'path';
import * as fs from 'fs';

const REQUIRED_PACKAGES = ['Pillow', 'numpy'];

/** Resolve the `uv` binary path from settings. */
function getUvPath(): string {
    return vscode.workspace
        .getConfiguration('simple-image-tool')
        .get<string>('uvPath', 'uv');
}

/** The .venv lives inside the extension's `python/` folder. */
function getVenvDir(context: vscode.ExtensionContext): string {
    return path.join(context.extensionPath, 'python', '.venv');
}

/** The Python binary inside the managed venv. */
function getVenvPython(context: vscode.ExtensionContext): string {
    const venvDir = getVenvDir(context);
    return process.platform === 'win32'
        ? path.join(venvDir, 'Scripts', 'python.exe')
        : path.join(venvDir, 'bin', 'python');
}

/** Check whether the venv already exists. */
function venvExists(context: vscode.ExtensionContext): boolean {
    return fs.existsSync(getVenvPython(context));
}

/** Run a shell command and return { stdout, stderr }. */
function exec(cmd: string, args: string[], cwd: string): Promise<{ stdout: string; stderr: string }> {
    return new Promise((resolve, reject) => {
        cp.execFile(cmd, args, { cwd, timeout: 120_000 }, (err, stdout, stderr) => {
            if (err) {
                reject(new Error(`${cmd} ${args.join(' ')} failed:\n${stderr || err.message}`));
            } else {
                resolve({ stdout, stderr });
            }
        });
    });
}

/**
 * Ensure the Python venv is ready with all required packages.
 * Creates the venv and installs packages if needed.
 * Returns the absolute path to the venv Python binary.
 */
export async function ensurePythonEnv(context: vscode.ExtensionContext): Promise<string> {
    const uvPath = getUvPath();
    const pythonDir = path.join(context.extensionPath, 'python');

    if (venvExists(context)) {
        return getVenvPython(context);
    }

    // Show progress while setting up
    return vscode.window.withProgress(
        {
            location: vscode.ProgressLocation.Notification,
            title: 'Simple Image Tool: Setting up Python environment…',
            cancellable: false,
        },
        async (progress) => {
            // 1. Create venv
            progress.report({ message: 'Creating virtual environment…' });
            try {
                await exec(uvPath, ['venv', getVenvDir(context)], pythonDir);
            } catch (e: any) {
                vscode.window.showErrorMessage(
                    `Failed to create venv. Is \`uv\` installed?\n${e.message}`
                );
                throw e;
            }

            // 2. Install packages
            progress.report({ message: 'Installing Pillow & numpy…' });
            try {
                await exec(
                    uvPath,
                    ['pip', 'install', '--python', getVenvPython(context), ...REQUIRED_PACKAGES],
                    pythonDir,
                );
            } catch (e: any) {
                vscode.window.showErrorMessage(
                    `Failed to install Python packages:\n${e.message}`
                );
                throw e;
            }

            vscode.window.showInformationMessage('Simple Image Tool: Python environment ready ✓');
            return getVenvPython(context);
        },
    );
}

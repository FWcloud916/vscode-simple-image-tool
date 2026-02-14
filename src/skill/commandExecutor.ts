import * as vscode from 'vscode';
import * as path from 'path';
import { ParsedOperation, ConvertOperation, ResizeOperation, MattingOperation } from './types';

/**
 * Execute image operations programmatically
 */
export class CommandExecutor {
    constructor(private context: vscode.ExtensionContext) {}

    /**
     * Execute a parsed operation
     */
    async execute(operation: ParsedOperation, stream: vscode.ChatResponseStream): Promise<void> {
        switch (operation.type) {
            case 'convert':
                return this.executeConvert(operation, stream);
            case 'resize':
                return this.executeResize(operation, stream);
            case 'matting':
                return this.executeMatting(operation, stream);
        }
    }

    private async executeConvert(
        operation: ConvertOperation,
        stream: vscode.ChatResponseStream
    ): Promise<void> {
        const total = operation.files.length;

        if (total === 0) {
            stream.markdown('⚠️ No files to convert.');
            return;
        }

        const formatMsg = operation.targetFormat
            ? ` to **${operation.targetFormat.toUpperCase()}**`
            : '';
        stream.markdown(`Converting ${total} file${total > 1 ? 's' : ''}${formatMsg}...\n\n`);

        let succeeded = 0;
        let failed = 0;

        for (const file of operation.files) {
            try {
                stream.markdown(`🔄 ${path.basename(file.fsPath)} → `);

                // Execute the convert command with target format
                await vscode.commands.executeCommand(
                    'simple-image-tool.convertImage',
                    file,
                    operation.targetFormat
                );

                const resultMsg = operation.targetFormat
                    ? `converted to ${operation.targetFormat.toUpperCase()}`
                    : 'converted';
                stream.markdown(`${resultMsg}\n`);
                succeeded++;
            } catch (error: any) {
                stream.markdown(`❌ failed: ${error.message}\n`);
                failed++;
            }
        }

        stream.markdown(`\n---\n✅ **${succeeded}** succeeded, ❌ **${failed}** failed`);
    }

    private async executeResize(
        operation: ResizeOperation,
        stream: vscode.ChatResponseStream
    ): Promise<void> {
        const total = operation.files.length;

        if (total === 0) {
            stream.markdown('⚠️ No files to resize.');
            return;
        }

        const dimMsg = operation.dimensions
            ? ` to **${operation.dimensions}**`
            : '';
        stream.markdown(`Resizing ${total} file${total > 1 ? 's' : ''}${dimMsg}...\n\n`);

        let succeeded = 0;
        let failed = 0;

        for (const file of operation.files) {
            try {
                stream.markdown(`🔄 ${path.basename(file.fsPath)} → `);

                // Execute the resize command with dimensions
                await vscode.commands.executeCommand(
                    'simple-image-tool.resizeImage',
                    file,
                    operation.dimensions
                );

                const resultMsg = operation.dimensions
                    ? `resized to ${operation.dimensions}`
                    : 'resized';
                stream.markdown(`${resultMsg}\n`);
                succeeded++;
            } catch (error: any) {
                stream.markdown(`❌ failed: ${error.message}\n`);
                failed++;
            }
        }

        stream.markdown(`\n---\n✅ **${succeeded}** succeeded, ❌ **${failed}** failed`);
    }

    private async executeMatting(
        operation: MattingOperation,
        stream: vscode.ChatResponseStream
    ): Promise<void> {
        const total = operation.files.length;

        if (total === 0) {
            stream.markdown('⚠️ No files to process.');
            return;
        }

        if (total > 1) {
            stream.markdown('⚠️ Image matting only supports one file at a time. Processing first file only.\n\n');
        }

        const file = operation.files[0];

        // Get user preference from settings
        const config = vscode.workspace.getConfiguration('simple-image-tool');
        const autoExecuteMode = config.get<string>('matting.autoExecute', 'preview');

        // Determine if we should execute directly
        let shouldExecuteDirectly = false;

        if (operation.colorToRemove && autoExecuteMode === 'execute') {
            shouldExecuteDirectly = true;
        } else if (operation.colorToRemove && autoExecuteMode === 'ask') {
            const choice = await vscode.window.showQuickPick(
                [
                    { label: '$(preview) Preview', value: 'preview', description: 'Open interactive panel to adjust settings' },
                    { label: '$(zap) Execute', value: 'execute', description: 'Apply matting directly and save' }
                ],
                {
                    placeHolder: `Remove ${operation.colorToRemove} background from ${path.basename(file.fsPath)}`
                }
            );

            if (!choice) {
                stream.markdown('⚠️ Operation cancelled.');
                return;
            }

            shouldExecuteDirectly = choice.value === 'execute';
        }

        // Build options
        const mattingOptions: any = {};
        if (operation.colorToRemove) {
            mattingOptions.initialColors = [operation.colorToRemove];
        }
        if (operation.tolerance !== undefined) {
            mattingOptions.tolerance = operation.tolerance;
        }
        mattingOptions.executeDirectly = shouldExecuteDirectly;

        // Show appropriate message
        if (shouldExecuteDirectly) {
            stream.markdown(`Applying matting to **${path.basename(file.fsPath)}**...\n\n`);
            if (operation.colorToRemove) {
                stream.markdown(`🎨 Target color: ${operation.colorToRemove}\n`);
            }
            if (operation.tolerance !== undefined) {
                stream.markdown(`🎯 Tolerance: ${operation.tolerance}\n`);
            }
        } else {
            stream.markdown(`Opening matting preview for **${path.basename(file.fsPath)}**...\n\n`);
            if (operation.colorToRemove) {
                stream.markdown(`🎨 Pre-selected color: ${operation.colorToRemove}\n`);
            }
            if (operation.tolerance !== undefined) {
                stream.markdown(`🎯 Tolerance: ${operation.tolerance}\n`);
            }
        }

        try {
            console.log('[CommandExecutor] Calling imageMatting with options:', mattingOptions);

            await vscode.commands.executeCommand(
                'simple-image-tool.imageMatting',
                file,
                mattingOptions
            );

            if (shouldExecuteDirectly) {
                stream.markdown('\n✅ Background removed and saved.');
            } else {
                stream.markdown('\n✅ Matting panel opened. Adjust settings and click "Apply Matting" to save.');
            }
        } catch (error: any) {
            stream.markdown(`\n❌ Failed: ${error.message}`);
        }
    }
}

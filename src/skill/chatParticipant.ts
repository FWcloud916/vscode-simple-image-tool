import * as vscode from 'vscode';
import { parseIntentWithAI, extractFilesFromContext, extractFilesFromRequest } from './intentParser';
import { CommandExecutor } from './commandExecutor';

const PARTICIPANT_ID = 'simple-image-tool.assistant';

interface IChatResult extends vscode.ChatResult {
    metadata: {
        command: string;
    };
}

/**
 * Register the chat participant for the image tool skill
 */
export function registerChatParticipant(context: vscode.ExtensionContext): vscode.Disposable {
    const executor = new CommandExecutor(context);

    const handler: vscode.ChatRequestHandler = async (
        request: vscode.ChatRequest,
        chatContext: vscode.ChatContext,
        stream: vscode.ChatResponseStream,
        token: vscode.CancellationToken
    ): Promise<IChatResult> => {
        // Strip #file: references from the prompt text (they're in request.references)
        const prompt = request.prompt.replace(/#file:[^\s]+/g, '').replace(/\s+/g, ' ').trim();

        // Show thinking indicator
        stream.progress('🤔 Analyzing your request with AI...');

        try {
            // Get workspace root for file resolution
            const workspaceRoot = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;

            // Parse the intent using AI
            const parseResult = await parseIntentWithAI(prompt, workspaceRoot);

            if (!parseResult.success || !parseResult.operation) {
                stream.markdown(`❌ ${parseResult.error}\n\n`);
                stream.markdown('### Examples:\n');
                stream.markdown('- `convert logo.png to webp`\n');
                stream.markdown('- `resize icon.png to 512x512`\n');
                stream.markdown('- `remove white background from product.jpg`\n');

                return { metadata: { command: 'error' } };
            }

            const operation = parseResult.operation;

            // If no files found in parsed operation, try to extract from current request references
            if (operation.files.length === 0) {
                const requestFiles = extractFilesFromRequest(request);
                if (requestFiles.length > 0) {
                    operation.files = requestFiles;
                }
            }

            // Still no files? Try chat history
            if (operation.files.length === 0) {
                const contextFiles = extractFilesFromContext(chatContext);
                if (contextFiles.length > 0) {
                    operation.files = contextFiles;
                }
            }

            // If still no files, prompt user
            if (operation.files.length === 0) {
                stream.markdown('⚠️ No image files found. Please:\n');
                stream.markdown('1. Specify a file path in your message, or\n');
                stream.markdown('2. Reference an image file by dragging it into the chat\n');

                return { metadata: { command: 'no_files' } };
            }

            // Execute the operation
            await executor.execute(operation, stream);

            return { metadata: { command: operation.type } };

        } catch (error: any) {
            stream.markdown(`\n\n❌ **Error:** ${error.message}`);
            return { metadata: { command: 'error' } };
        }
    };

    // Register the chat participant
    const participant = vscode.chat.createChatParticipant(PARTICIPANT_ID, handler);

    participant.iconPath = vscode.Uri.file(
        require('path').join(context.extensionPath, 'icon.png')
    );

    // Set up follow-up prompts
    participant.followupProvider = {
        provideFollowups(
            result: IChatResult,
            context: vscode.ChatContext,
            token: vscode.CancellationToken
        ) {
            const followups: vscode.ChatFollowup[] = [];

            if (result.metadata.command === 'convert') {
                followups.push({
                    prompt: 'convert to another format',
                    label: 'Convert to another format'
                });
            } else if (result.metadata.command === 'resize') {
                followups.push({
                    prompt: 'resize to different dimensions',
                    label: 'Resize to different dimensions'
                });
            } else if (result.metadata.command === 'matting') {
                followups.push({
                    prompt: 'adjust tolerance',
                    label: 'Adjust tolerance'
                });
            }

            // Always offer other operations
            if (result.metadata.command !== 'convert') {
                followups.push({
                    prompt: 'convert image format',
                    label: 'Convert format'
                });
            }
            if (result.metadata.command !== 'resize') {
                followups.push({
                    prompt: 'resize image',
                    label: 'Resize'
                });
            }
            if (result.metadata.command !== 'matting') {
                followups.push({
                    prompt: 'remove background',
                    label: 'Remove background'
                });
            }

            return followups;
        }
    };

    context.subscriptions.push(participant);
    return participant;
}

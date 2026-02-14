import * as vscode from 'vscode';

export interface ImageOperation {
    type: 'convert' | 'resize' | 'matting';
    files: vscode.Uri[];
}

export interface ConvertOperation extends ImageOperation {
    type: 'convert';
    targetFormat?: 'jpg' | 'png' | 'webp' | 'svg' | 'bmp' | 'tiff' | 'gif';
    quality?: number;
}

export interface ResizeOperation extends ImageOperation {
    type: 'resize';
    dimensions?: string; // e.g., "800x600", "512x", "x256"
}

export interface MattingOperation extends ImageOperation {
    type: 'matting';
    colorToRemove?: string; // hex color like "#FFFFFF"
    tolerance?: number; // 0-100
    feather?: number; // 0-20
}

export type ParsedOperation = ConvertOperation | ResizeOperation | MattingOperation;

export interface ParseResult {
    success: boolean;
    operation?: ParsedOperation;
    error?: string;
}

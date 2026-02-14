import * as vscode from 'vscode';
import * as cp from 'child_process';
import * as path from 'path';
import * as fs from 'fs';

export interface MattingOptions {
    initialColors?: string[];  // hex colors like ["#FFFFFF"]
    tolerance?: number;
    feather?: number;
    executeDirectly?: boolean;  // if true, execute without opening preview panel
}

export class MattingPanel {
    public static currentPanel: MattingPanel | undefined;
    private static readonly viewType = 'stickerMatting';

    private readonly _panel: vscode.WebviewPanel;
    private readonly _context: vscode.ExtensionContext;
    private _imageUri: vscode.Uri;
    private _pythonPath: string;
    private _options: MattingOptions;
    private _disposables: vscode.Disposable[] = [];

    /* ------------------------------------------------------------------ */
    /*  Public API                                                         */
    /* ------------------------------------------------------------------ */

    public static createOrShow(context: vscode.ExtensionContext, imageUri: vscode.Uri, pythonPath: string, options?: MattingOptions) {
        console.log('[MattingPanel] createOrShow called with options:', JSON.stringify(options));
        const column = vscode.ViewColumn.One;

        if (MattingPanel.currentPanel) {
            console.log('[MattingPanel] Reusing existing panel');
            MattingPanel.currentPanel._panel.reveal(column);
            MattingPanel.currentPanel._options = options || {};
            MattingPanel.currentPanel._updateImage(imageUri);
            MattingPanel.currentPanel._sendInitialOptions();
            return;
        }
        console.log('[MattingPanel] Creating new panel');

        const panel = vscode.window.createWebviewPanel(
            MattingPanel.viewType,
            `Matting: ${path.basename(imageUri.fsPath)}`,
            column,
            { enableScripts: true, retainContextWhenHidden: true }
        );

        MattingPanel.currentPanel = new MattingPanel(panel, context, imageUri, pythonPath, options);
    }

    public dispose() {
        MattingPanel.currentPanel = undefined;
        this._panel.dispose();
        this._disposables.forEach(d => d.dispose());
        this._disposables = [];
    }

    /* ------------------------------------------------------------------ */
    /*  Constructor                                                        */
    /* ------------------------------------------------------------------ */

    private constructor(
        panel: vscode.WebviewPanel,
        context: vscode.ExtensionContext,
        imageUri: vscode.Uri,
        pythonPath: string,
        options?: MattingOptions,
    ) {
        this._panel = panel;
        this._context = context;
        this._imageUri = imageUri;
        this._pythonPath = pythonPath;
        this._options = options || {};

        this._panel.webview.html = this._getHtml();

        this._panel.webview.onDidReceiveMessage(
            msg => this._onMessage(msg),
            null,
            this._disposables,
        );

        this._panel.onDidDispose(() => this.dispose(), null, this._disposables);
    }

    /* ------------------------------------------------------------------ */
    /*  Image helpers                                                       */
    /* ------------------------------------------------------------------ */

    private _updateImage(uri: vscode.Uri) {
        this._imageUri = uri;
        this._panel.title = `Matting: ${path.basename(uri.fsPath)}`;
        this._sendImage();
    }

    private _sendImage() {
        const buffer = fs.readFileSync(this._imageUri.fsPath);
        const ext = path.extname(this._imageUri.fsPath).toLowerCase();
        const mimeMap: Record<string, string> = {
            '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
            '.png': 'image/png', '.webp': 'image/webp',
            '.bmp': 'image/bmp', '.gif': 'image/gif',
            '.tiff': 'image/tiff',
        };
        const mime = mimeMap[ext] || 'image/png';
        const b64 = buffer.toString('base64');
        this._panel.webview.postMessage({
            command: 'loadImage',
            dataUrl: 'data:' + mime + ';base64,' + b64,
        });
    }

    /* ------------------------------------------------------------------ */
    /*  Message handling                                                    */
    /* ------------------------------------------------------------------ */

    private async _onMessage(msg: any) {
        switch (msg.command) {
            case 'ready':
                this._sendImage();
                this._sendInitialOptions();
                break;
            case 'apply':
                this._runMatting(msg.colors, msg.tolerance, msg.feather);
                break;
            case 'save':
                await this._saveResult(msg.dataUrl);
                break;
        }
    }

    public _sendInitialOptions() {
        const opts = this._options;
        console.log('[MattingPanel] _sendInitialOptions called, options:', JSON.stringify(opts));
        if (opts.initialColors && opts.initialColors.length > 0) {
            console.log('[MattingPanel] Sending setInitialColors to webview:', opts.initialColors);
            this._panel.webview.postMessage({
                command: 'setInitialColors',
                colors: opts.initialColors,
                tolerance: opts.tolerance,
                feather: opts.feather,
            });
        } else {
            console.log('[MattingPanel] Not sending colors - none provided or empty');
        }
    }

    private _runMatting(colors: string, tolerance: number, feather: number) {
        const pythonPath = this._pythonPath;
        const script = path.join(this._context.extensionPath, 'python', 'image_matting.py');

        this._panel.webview.postMessage({ command: 'status', text: 'Processing…', busy: true });

        cp.execFile(
            pythonPath,
            [script, this._imageUri.fsPath, colors, String(tolerance), String(feather)],
            { maxBuffer: 100 * 1024 * 1024 },
            (err, stdout, stderr) => {
                if (err) {
                    this._panel.webview.postMessage({
                        command: 'status',
                        text: 'Error: ' + (stderr || err.message),
                        busy: false,
                    });
                    return;
                }
                try {
                    const result = JSON.parse(stdout.trim());
                    if (result.success) {
                        this._panel.webview.postMessage({
                            command: 'result',
                            dataUrl: 'data:image/png;base64,' + result.base64,
                        });
                        this._panel.webview.postMessage({
                            command: 'status', text: 'Matting applied ✓', busy: false,
                        });
                    } else {
                        this._panel.webview.postMessage({
                            command: 'status', text: 'Error: ' + result.error, busy: false,
                        });
                    }
                } catch {
                    this._panel.webview.postMessage({
                        command: 'status', text: 'Unexpected Python output', busy: false,
                    });
                }
            },
        );
    }

    private async _saveResult(dataUrl: string) {
        const stem = path.basename(this._imageUri.fsPath, path.extname(this._imageUri.fsPath));
        const defaultPath = path.join(path.dirname(this._imageUri.fsPath), stem + '_matted.png');

        const saveUri = await vscode.window.showSaveDialog({
            defaultUri: vscode.Uri.file(defaultPath),
            filters: { 'PNG Image': ['png'] },
        });
        if (!saveUri) { return; }

        const base64 = dataUrl.replace(/^data:image\/\w+;base64,/, '');
        fs.writeFileSync(saveUri.fsPath, Buffer.from(base64, 'base64'));
        vscode.window.showInformationMessage('Saved: ' + path.basename(saveUri.fsPath));
    }

    /* ------------------------------------------------------------------ */
    /*  Webview HTML                                                        */
    /* ------------------------------------------------------------------ */

    private _getHtml(): string {
        const nonce = getNonce();

        return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy"
  content="default-src 'none'; img-src data:; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}';">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<style nonce="${nonce}">
*{margin:0;padding:0;box-sizing:border-box}
body{overflow:hidden;background:var(--vscode-editor-background);color:var(--vscode-foreground);font-family:var(--vscode-font-family);font-size:var(--vscode-font-size)}
.container{display:flex;height:100vh}
.canvas-area{flex:1;display:flex;align-items:center;justify-content:center;overflow:auto;padding:16px;background:var(--vscode-editor-background);position:relative}
.canvas-wrap{position:relative;display:inline-block}
.zoom-bar{position:absolute;bottom:12px;left:50%;transform:translateX(-50%);display:flex;align-items:center;gap:4px;padding:4px 8px;border-radius:6px;background:var(--vscode-editor-background);border:1px solid var(--vscode-panel-border);box-shadow:0 2px 8px rgba(0,0,0,.3);z-index:10;opacity:0.9}
.zoom-bar:hover{opacity:1}
.zoom-bar button{width:28px;height:28px;border:1px solid var(--vscode-panel-border);border-radius:4px;background:var(--vscode-button-secondaryBackground);color:var(--vscode-button-secondaryForeground);cursor:pointer;font-size:14px;display:flex;align-items:center;justify-content:center;padding:0}
.zoom-bar button:hover{background:var(--vscode-button-secondaryHoverBackground)}
.zoom-label{font-size:11px;font-family:monospace;min-width:44px;text-align:center;user-select:none}
canvas#canvas{cursor:crosshair;display:block;border:1px solid var(--vscode-panel-border);box-shadow:0 2px 8px rgba(0,0,0,.25)}
canvas#overlay{position:absolute;left:0;top:0;pointer-events:none;border:1px solid transparent}
.sidebar{width:300px;min-width:300px;padding:16px;overflow-y:auto;background:var(--vscode-sideBar-background);border-left:1px solid var(--vscode-sideBar-border,var(--vscode-panel-border));display:flex;flex-direction:column;gap:14px}
.section{background:var(--vscode-editor-background);padding:12px;border-radius:6px;border:1px solid var(--vscode-panel-border)}
.section h3{font-size:13px;font-weight:600;margin-bottom:8px}
.hint{font-size:11px;opacity:.7;margin-bottom:8px;line-height:1.4}
.color-list{max-height:160px;overflow-y:auto;display:flex;flex-direction:column;gap:4px}
.color-empty{font-size:11px;opacity:.5;padding:8px 0;text-align:center}
.color-item{display:flex;align-items:center;gap:8px;padding:4px 6px;border-radius:4px;background:var(--vscode-list-hoverBackground,rgba(255,255,255,.04))}
.color-item.disabled{opacity:.4}
.color-cb{accent-color:var(--vscode-button-background);flex-shrink:0}
.swatch-sm{width:22px;height:22px;border-radius:4px;border:1px solid var(--vscode-panel-border);flex-shrink:0}
.hex-label{flex:1;font-size:11px;font-family:monospace;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.remove-btn{background:none;border:none;color:var(--vscode-foreground);opacity:.5;cursor:pointer;font-size:16px;line-height:1;padding:0 2px}
.remove-btn:hover{opacity:1;color:var(--vscode-errorForeground)}
.tool-bar{display:flex;gap:4px;flex-wrap:wrap;margin-bottom:8px}
.tool-btn{min-width:44px;height:32px;padding:0 8px;border:1px solid var(--vscode-panel-border);border-radius:4px;background:var(--vscode-button-secondaryBackground);color:var(--vscode-button-secondaryForeground);cursor:pointer;font-size:11px;font-family:var(--vscode-font-family);display:flex;align-items:center;justify-content:center}
.tool-btn:hover{background:var(--vscode-button-secondaryHoverBackground)}
.tool-btn.active{background:var(--vscode-button-background);color:var(--vscode-button-foreground);border-color:var(--vscode-button-background)}
.param{margin-bottom:10px}
.param:last-child{margin-bottom:0}
.param-header{display:flex;justify-content:space-between;margin-bottom:3px}
.param-header label{font-size:12px;font-weight:600}
.param-header span{font-size:12px;font-family:monospace;opacity:.8}
input[type="range"]{width:100%;accent-color:var(--vscode-button-background)}
.check-row{display:flex;align-items:center;gap:8px;font-size:12px}
.check-row input{accent-color:var(--vscode-button-background)}
.status-bar{font-size:12px;padding:8px 10px;border-radius:4px;background:var(--vscode-inputValidation-infoBackground);border:1px solid var(--vscode-inputValidation-infoBorder,transparent);display:none;line-height:1.4;word-break:break-word}
.button-group{display:flex;flex-direction:column;gap:8px;margin-top:auto}
.btn{padding:8px 16px;border:none;border-radius:4px;cursor:pointer;font-size:13px;font-family:var(--vscode-font-family);text-align:center}
.btn:disabled{opacity:.45;cursor:not-allowed}
.btn.primary{background:var(--vscode-button-background);color:var(--vscode-button-foreground)}
.btn.primary:hover:not(:disabled){background:var(--vscode-button-hoverBackground)}
.btn.secondary{background:var(--vscode-button-secondaryBackground);color:var(--vscode-button-secondaryForeground)}
.btn.secondary:hover:not(:disabled){background:var(--vscode-button-secondaryHoverBackground)}
.btn-sm{padding:4px 10px;font-size:11px}
.hidden{display:none!important}
</style>
</head>
<body>
<div class="container">
  <div class="canvas-area">
    <div class="canvas-wrap">
      <canvas id="canvas"></canvas>
      <canvas id="overlay"></canvas>
    </div>
    <div class="zoom-bar">
      <button id="zoomOutBtn" title="Zoom Out">&#8722;</button>
      <span id="zoomLabel" class="zoom-label">Fit</span>
      <button id="zoomInBtn" title="Zoom In">&#43;</button>
      <button id="zoomFitBtn" title="Fit to Window" style="font-size:11px;width:auto;padding:0 6px">Fit</button>
    </div>
  </div>
  <div class="sidebar">
    <div class="section">
      <h3>&#127912; Pick Colors</h3>
      <p class="hint">Click on the image to pick background colors to remove</p>
      <div id="colorList" class="color-list"></div>
      <button id="clearColorsBtn" class="btn secondary btn-sm hidden" style="margin-top:6px">Clear All</button>
    </div>
    <div class="section">
      <h3>&#128295; Parameters</h3>
      <div class="param">
        <div class="param-header"><label>Tolerance</label><span id="toleranceVal">30</span></div>
        <input type="range" id="tolerance" min="0" max="200" value="30">
      </div>
      <div class="param">
        <div class="param-header"><label>Feather Edge</label><span id="featherVal">5</span></div>
        <input type="range" id="feather" min="0" max="50" value="5">
      </div>
    </div>
    <div class="section">
      <div class="check-row">
        <input type="checkbox" id="preview" checked>
        <label for="preview">Preview selected range</label>
      </div>
    </div>
    <div class="section">
      <div class="check-row">
        <input type="checkbox" id="checkerboard" checked>
        <label for="checkerboard">Show transparency grid</label>
      </div>
    </div>
    <div class="section">
      <h3>&#9986; Deselect Tools</h3>
      <p class="hint">Protect areas from being removed</p>
      <div class="tool-bar">
        <button class="tool-btn active" data-tool="picker" title="Color Picker">Pick</button>
        <button class="tool-btn" data-tool="brush" title="Protection Brush">Brush</button>
        <button class="tool-btn" data-tool="circle" title="Protection Ellipse">Circle</button>
        <button class="tool-btn" data-tool="rect" title="Protection Rectangle">Rect</button>
        <button class="tool-btn" data-tool="eraser" title="Erase Protection">Eraser</button>
      </div>
      <div id="brushSizeRow" class="param hidden">
        <div class="param-header"><label>Brush Size</label><span id="brushSizeVal">20</span></div>
        <input type="range" id="brushSize" min="2" max="100" value="20">
      </div>
      <button id="clearMaskBtn" class="btn secondary btn-sm" style="margin-top:4px">Clear Protected Areas</button>
    </div>
    <div id="status" class="status-bar"></div>
    <div class="button-group">
      <button id="applyBtn" class="btn primary" disabled>Apply Matting</button>
      <button id="saveBtn" class="btn primary" disabled>Save PNG</button>
      <button id="resetBtn" class="btn secondary">Reset</button>
    </div>
  </div>
</div>
<script nonce="${nonce}">
(function(){
    var vscode=acquireVsCodeApi();
    var canvas=document.getElementById('canvas');
    var ctx=canvas.getContext('2d',{willReadFrequently:true});
    var overlayEl=document.getElementById('overlay');
    var oCtx=overlayEl.getContext('2d');
    var colorListEl=document.getElementById('colorList');
    var clearColorsBtn=document.getElementById('clearColorsBtn');
    var toleranceSlider=document.getElementById('tolerance');
    var toleranceVal=document.getElementById('toleranceVal');
    var featherSlider=document.getElementById('feather');
    var featherVal=document.getElementById('featherVal');
    var previewCb=document.getElementById('preview');
    var checkerCb=document.getElementById('checkerboard');
    var applyBtn=document.getElementById('applyBtn');
    var saveBtn=document.getElementById('saveBtn');
    var resetBtn=document.getElementById('resetBtn');
    var statusEl=document.getElementById('status');
    var brushSizeSlider=document.getElementById('brushSize');
    var brushSizeVal=document.getElementById('brushSizeVal');
    var clearMaskBtn=document.getElementById('clearMaskBtn');
    var toolBtns=document.querySelectorAll('.tool-btn');

    var originalImg=null;
    var processedImg=null;
    var showProcessed=false;
    var pickedColors=[];  /* {r,g,b,hex,enabled} */

    var offCanvas=document.createElement('canvas');
    var offCtx=offCanvas.getContext('2d',{willReadFrequently:true});

    /* ── Protection mask layer ── */
    var maskCanvas=document.createElement('canvas');
    var maskCtx=maskCanvas.getContext('2d',{willReadFrequently:true});

    /* ── Tool state ── */
    var activeTool='picker'; /* picker|brush|circle|rect|eraser */
    var isDrawing=false;
    var dragStart=null;
    var lastBrushPt=null;

    /* ── Zoom state ── */
    var zoomLevel=0; /* 0 = fit-to-window, >0 = explicit percentage */
    var zoomFitScale=1;
    var ZOOM_STEPS=[10,25,33,50,67,75,80,90,100,110,125,150,175,200,250,300,400,500];
    var zoomInBtn=document.getElementById('zoomInBtn');
    var zoomOutBtn=document.getElementById('zoomOutBtn');
    var zoomFitBtn=document.getElementById('zoomFitBtn');
    var zoomLabel=document.getElementById('zoomLabel');

    vscode.postMessage({command:'ready'});

    /* ── Messages from extension ── */
    window.addEventListener('message',function(ev){
        var msg=ev.data;
        if(msg.command==='loadImage'){
            var img=new Image();
            img.onload=function(){
                originalImg=img;
                processedImg=null;
                showProcessed=false;
                offCanvas.width=img.width;offCanvas.height=img.height;
                offCtx.drawImage(img,0,0);
                maskCanvas.width=img.width;maskCanvas.height=img.height;
                maskCtx.clearRect(0,0,img.width,img.height);
                fitAndDraw();
                saveBtn.disabled=true;
                setStatus('Image loaded ('+img.width+'\\u00d7'+img.height+'). Pick colors or use tools.');
            };
            img.src=msg.dataUrl;
        }else if(msg.command==='result'){
            var img2=new Image();
            img2.onload=function(){
                var url=compositeWithMask(img2);
                var img3=new Image();
                img3.onload=function(){
                    processedImg=img3;
                    showProcessed=true;
                    fitAndDraw();
                    saveBtn.disabled=false;
                    applyBtn.disabled=false;
                };
                img3.src=url;
            };
            img2.src=msg.dataUrl;
        }else if(msg.command==='status'){
            setStatus(msg.text);
            if(!msg.busy)updateApplyBtn();
        }else if(msg.command==='setInitialColors'){
            /* Pre-populate colors from chat participant */
            console.log('[Webview] Received setInitialColors:', msg);
            function applyInitialColors(m){
                console.log('[Webview] Applying initial colors, originalImg exists:', !!originalImg);
                pickedColors=[];
                var colors=m.colors||[];
                console.log('[Webview] Processing colors:', colors);
                colors.forEach(function(hex){
                    hex=hex.toUpperCase();
                    var h=hex.replace('#','');
                    var r=parseInt(h.substring(0,2),16);
                    var g=parseInt(h.substring(2,4),16);
                    var b=parseInt(h.substring(4,6),16);
                    console.log('[Webview] Adding color:', hex, 'rgb('+r+','+g+','+b+')');
                    pickedColors.push({r:r,g:g,b:b,hex:hex,enabled:true});
                });
                if(m.tolerance!==undefined){toleranceSlider.value=String(m.tolerance);toleranceVal.textContent=String(m.tolerance);}
                if(m.feather!==undefined){featherSlider.value=String(m.feather);featherVal.textContent=String(m.feather);}
                console.log('[Webview] Final pickedColors:', pickedColors);
                renderColorList();updateApplyBtn();
                clearColorsBtn.classList.remove('hidden');
                schedulePreview();
            }
            /* Defer until image loaded if needed */
            if(!originalImg){
                console.log('[Webview] Image not loaded yet, waiting...');
                var waitCount=0;
                var waitInterval=setInterval(function(){
                    waitCount++;
                    if(originalImg||waitCount>50){
                        clearInterval(waitInterval);
                        if(originalImg){
                            console.log('[Webview] Image loaded after waiting');
                            applyInitialColors(msg);
                        }else{
                            console.log('[Webview] Timeout waiting for image');
                        }
                    }
                },100);
            }else{
                console.log('[Webview] Image already loaded, applying immediately');
                applyInitialColors(msg);
            }
            if(msg.tolerance!==undefined){toleranceSlider.value=String(msg.tolerance);toleranceVal.textContent=String(msg.tolerance);}
            if(msg.feather!==undefined){featherSlider.value=String(msg.feather);featherVal.textContent=String(msg.feather);}
            renderColorList();updateApplyBtn();
            clearColorsBtn.classList.remove('hidden');
            schedulePreview();
        }
    });

    /* ── Mask compositing: restore original pixels where mask is white ── */
    function compositeWithMask(mattedImg){
        var c=document.createElement('canvas');
        c.width=originalImg.width;c.height=originalImg.height;
        var cc=c.getContext('2d',{willReadFrequently:true});
        cc.drawImage(mattedImg,0,0);
        var cd=cc.getImageData(0,0,c.width,c.height);
        var od=offCtx.getImageData(0,0,offCanvas.width,offCanvas.height);
        var md=maskCtx.getImageData(0,0,maskCanvas.width,maskCanvas.height);
        var d=cd.data,o=od.data,m=md.data;
        for(var i=0;i<d.length;i+=4){
            if(m[i+3]>128){d[i]=o[i];d[i+1]=o[i+1];d[i+2]=o[i+2];d[i+3]=o[i+3];}
        }
        cc.putImageData(cd,0,0);
        return c.toDataURL('image/png');
    }

    /* ── Tool selection ── */
    toolBtns.forEach(function(btn){
        btn.addEventListener('click',function(){
            activeTool=this.getAttribute('data-tool');
            toolBtns.forEach(function(b){b.classList.remove('active');});
            this.classList.add('active');
            document.getElementById('brushSizeRow').classList.toggle('hidden',
                activeTool!=='brush'&&activeTool!=='eraser');
            canvas.style.cursor=(activeTool==='brush'||activeTool==='eraser')?'none':'crosshair';
            syncOverlay();oCtx.clearRect(0,0,overlayEl.width,overlayEl.height);
        });
    });

    brushSizeSlider.addEventListener('input',function(){
        brushSizeVal.textContent=brushSizeSlider.value;
    });
    clearMaskBtn.addEventListener('click',function(){
        maskCtx.clearRect(0,0,maskCanvas.width,maskCanvas.height);
        schedulePreview();
    });

    /* ── Coordinate helper ── */
    function getCanvasCoords(e){
        var rect=canvas.getBoundingClientRect();
        return {
            x:Math.floor((e.clientX-rect.left)*canvas.width/rect.width),
            y:Math.floor((e.clientY-rect.top)*canvas.height/rect.height)
        };
    }
    function syncOverlay(){
        overlayEl.width=canvas.width;overlayEl.height=canvas.height;
        overlayEl.style.width=canvas.style.width;
        overlayEl.style.height=canvas.style.height;
    }

    /* ── Mouse handlers ── */
    canvas.addEventListener('mousedown',function(e){
        if(!originalImg)return;
        var p=getCanvasCoords(e);
        if(p.x<0||p.x>=canvas.width||p.y<0||p.y>=canvas.height)return;
        if(activeTool==='picker'){pickColor(p.x,p.y);return;}
        isDrawing=true;
        if(activeTool==='brush'||activeTool==='eraser'){
            lastBrushPt=p;paintBrushAt(p.x,p.y);fitAndDraw();
        }else{dragStart=p;}
    });

    canvas.addEventListener('mousemove',function(e){
        var p=getCanvasCoords(e);
        /* cursor indicator for brush/eraser */
        if(activeTool==='brush'||activeTool==='eraser'){
            if(!isDrawing){
                syncOverlay();oCtx.clearRect(0,0,overlayEl.width,overlayEl.height);
                drawBrushCursor(p);
            }
        }
        if(!isDrawing)return;
        if(activeTool==='brush'||activeTool==='eraser'){
            var dx=p.x-lastBrushPt.x,dy=p.y-lastBrushPt.y;
            var dist=Math.sqrt(dx*dx+dy*dy);
            var step=Math.max(1,parseInt(brushSizeSlider.value)/4);
            if(dist>=step){
                var steps=Math.ceil(dist/step);
                for(var i=1;i<=steps;i++){
                    var t=i/steps;
                    paintBrushAt(Math.round(lastBrushPt.x+dx*t),Math.round(lastBrushPt.y+dy*t));
                }
                lastBrushPt=p;
            }
            fitAndDraw();
            /* redraw cursor after fitAndDraw (which clears overlay) */
            drawBrushCursor(p);
        }else if((activeTool==='circle'||activeTool==='rect')&&dragStart){
            syncOverlay();oCtx.clearRect(0,0,overlayEl.width,overlayEl.height);
            drawShapePreview(dragStart,p);
        }
    });

    canvas.addEventListener('mouseup',function(e){
        if(!isDrawing)return;
        isDrawing=false;
        var p=getCanvasCoords(e);
        if(activeTool==='circle'&&dragStart)drawMaskEllipse(dragStart,p);
        else if(activeTool==='rect'&&dragStart)drawMaskRect(dragStart,p);
        dragStart=null;lastBrushPt=null;
        syncOverlay();oCtx.clearRect(0,0,overlayEl.width,overlayEl.height);
        schedulePreview();
    });

    canvas.addEventListener('mouseleave',function(){
        if(activeTool==='brush'||activeTool==='eraser'){
            syncOverlay();oCtx.clearRect(0,0,overlayEl.width,overlayEl.height);
        }
        if(isDrawing){isDrawing=false;dragStart=null;lastBrushPt=null;schedulePreview();}
    });

    /* ── Mask drawing ── */
    function drawBrushCursor(p){
        syncOverlay();oCtx.clearRect(0,0,overlayEl.width,overlayEl.height);
        var r=parseInt(brushSizeSlider.value)/2;
        oCtx.strokeStyle=activeTool==='brush'?'rgba(0,120,255,0.8)':'rgba(255,80,80,0.8)';
        oCtx.lineWidth=1.5;
        oCtx.beginPath();oCtx.arc(p.x,p.y,r,0,Math.PI*2);oCtx.stroke();
    }
    function paintBrushAt(x,y){
        var r=parseInt(brushSizeSlider.value)/2;
        maskCtx.globalCompositeOperation=activeTool==='eraser'?'destination-out':'source-over';
        maskCtx.fillStyle='white';
        maskCtx.beginPath();maskCtx.arc(x,y,r,0,Math.PI*2);maskCtx.fill();
        maskCtx.globalCompositeOperation='source-over';
    }
    function drawMaskEllipse(s,e){
        var cx=(s.x+e.x)/2,cy=(s.y+e.y)/2;
        var rx=Math.abs(e.x-s.x)/2,ry=Math.abs(e.y-s.y)/2;
        maskCtx.fillStyle='white';
        maskCtx.beginPath();maskCtx.ellipse(cx,cy,Math.max(rx,1),Math.max(ry,1),0,0,Math.PI*2);
        maskCtx.fill();
    }
    function drawMaskRect(s,e){
        maskCtx.fillStyle='white';
        maskCtx.fillRect(Math.min(s.x,e.x),Math.min(s.y,e.y),Math.abs(e.x-s.x),Math.abs(e.y-s.y));
    }
    function drawShapePreview(s,e){
        oCtx.strokeStyle='rgba(0,120,255,0.9)';oCtx.lineWidth=2;oCtx.setLineDash([6,4]);
        if(activeTool==='circle'){
            var cx=(s.x+e.x)/2,cy=(s.y+e.y)/2;
            oCtx.beginPath();
            oCtx.ellipse(cx,cy,Math.max(Math.abs(e.x-s.x)/2,1),Math.max(Math.abs(e.y-s.y)/2,1),0,0,Math.PI*2);
            oCtx.stroke();
        }else{
            oCtx.strokeRect(Math.min(s.x,e.x),Math.min(s.y,e.y),Math.abs(e.x-s.x),Math.abs(e.y-s.y));
        }
        oCtx.setLineDash([]);
    }

    /* ── Color picking ── */
    function pickColor(x,y){
        var px=offCtx.getImageData(x,y,1,1).data;
        var r=px[0],g=px[1],b=px[2];
        var hex='#'+toHex(r)+toHex(g)+toHex(b);
        for(var i=0;i<pickedColors.length;i++){if(pickedColors[i].hex===hex)return;}
        pickedColors.push({r:r,g:g,b:b,hex:hex,enabled:true});
        renderColorList();updateApplyBtn();
        clearColorsBtn.classList.remove('hidden');
        schedulePreview();
    }
    function toHex(n){var s=n.toString(16);return s.length<2?'0'+s:s;}

    /* ── Color list rendering ── */
    function renderColorList(){
        while(colorListEl.firstChild)colorListEl.removeChild(colorListEl.firstChild);
        if(pickedColors.length===0){
            var empty=document.createElement('div');
            empty.className='color-empty';
            empty.textContent='No colors picked yet';
            colorListEl.appendChild(empty);
            clearColorsBtn.classList.add('hidden');
            return;
        }
        pickedColors.forEach(function(c,i){
            var item=document.createElement('div');
            item.className='color-item'+(c.enabled?'':' disabled');

            var cb=document.createElement('input');
            cb.type='checkbox';cb.className='color-cb';cb.checked=c.enabled;
            cb.setAttribute('data-index',String(i));
            cb.addEventListener('change',function(ev){
                ev.stopPropagation();
                pickedColors[parseInt(this.getAttribute('data-index'))].enabled=this.checked;
                renderColorList();updateApplyBtn();schedulePreview();
            });

            var sw=document.createElement('div');
            sw.className='swatch-sm';sw.style.backgroundColor=c.hex;

            var lbl=document.createElement('span');
            lbl.className='hex-label';
            lbl.textContent=c.hex.toUpperCase()+' ('+c.r+','+c.g+','+c.b+')';

            var btn=document.createElement('button');
            btn.className='remove-btn';btn.textContent='\\u00d7';
            btn.setAttribute('data-index',String(i));
            btn.addEventListener('click',function(ev){
                ev.stopPropagation();
                pickedColors.splice(parseInt(this.getAttribute('data-index')),1);
                renderColorList();updateApplyBtn();schedulePreview();
            });

            item.appendChild(cb);item.appendChild(sw);item.appendChild(lbl);item.appendChild(btn);
            colorListEl.appendChild(item);
        });
    }

    function updateApplyBtn(){
        applyBtn.disabled=!pickedColors.some(function(c){return c.enabled;});
    }

    clearColorsBtn.addEventListener('click',function(){
        pickedColors=[];renderColorList();applyBtn.disabled=true;schedulePreview();
    });

    /* ── Sliders ── */
    toleranceSlider.addEventListener('input',function(){toleranceVal.textContent=toleranceSlider.value;schedulePreview();});
    featherSlider.addEventListener('input',function(){featherVal.textContent=featherSlider.value;schedulePreview();});
    previewCb.addEventListener('change',function(){fitAndDraw();});
    checkerCb.addEventListener('change',function(){fitAndDraw();});

    /* ── Buttons ── */
    applyBtn.addEventListener('click',function(){
        var enabled=pickedColors.filter(function(c){return c.enabled;});
        if(enabled.length===0)return;
        applyBtn.disabled=true;
        vscode.postMessage({
            command:'apply',
            colors:enabled.map(function(c){return c.hex;}).join(','),
            tolerance:parseInt(toleranceSlider.value),
            feather:parseInt(featherSlider.value)
        });
    });

    saveBtn.addEventListener('click',function(){
        if(!processedImg)return;
        vscode.postMessage({command:'save',dataUrl:processedImg.src});
    });

    resetBtn.addEventListener('click',function(){
        processedImg=null;showProcessed=false;
        pickedColors=[];previewOverlay=null;
        maskCtx.clearRect(0,0,maskCanvas.width,maskCanvas.height);
        renderColorList();applyBtn.disabled=true;saveBtn.disabled=true;
        fitAndDraw();setStatus('Reset. Click to pick new colors.');
    });

    /* ── Preview overlay ── */
    var previewOverlay=null;
    var previewTimer=null;

    function schedulePreview(){
        if(previewTimer)clearTimeout(previewTimer);
        previewTimer=setTimeout(computePreview,80);
    }

    function computePreview(){
        previewTimer=null;
        if(!originalImg||showProcessed){previewOverlay=null;fitAndDraw();return;}
        var enabled=pickedColors.filter(function(c){return c.enabled;});
        if(enabled.length===0){previewOverlay=null;fitAndDraw();return;}

        var w=offCanvas.width,h=offCanvas.height;
        var src=offCtx.getImageData(0,0,w,h);
        var sd=src.data;
        var msk=maskCtx.getImageData(0,0,w,h);
        var md=msk.data;
        var ov=ctx.createImageData(w,h);
        var od=ov.data;
        var tol=parseFloat(toleranceSlider.value);
        var feath=parseFloat(featherSlider.value);

        for(var p=0;p<w*h;p++){
            var idx=p*4;
            /* Blue tint for protected pixels */
            if(md[idx+3]>128){
                od[idx]=60;od[idx+1]=120;od[idx+2]=255;od[idx+3]=70;
                continue;
            }
            var pr=sd[idx],pg=sd[idx+1],pb=sd[idx+2];
            var minAlpha=1.0;
            for(var ci=0;ci<enabled.length;ci++){
                var ec=enabled[ci];
                var dr=pr-ec.r,dg=pg-ec.g,db=pb-ec.b;
                var dist=Math.sqrt(dr*dr+dg*dg+db*db);
                var a;
                if(feath>0){a=Math.min(Math.max((dist-tol)/feath,0),1);}
                else{a=dist<=tol?0:1;}
                if(a<minAlpha)minAlpha=a;
            }
            var strength=1.0-minAlpha;
            if(strength>0.01){
                od[idx]=255;od[idx+1]=60;od[idx+2]=60;
                od[idx+3]=Math.round(strength*140);
            }
        }
        previewOverlay=ov;
        fitAndDraw();
    }

    /* ── Zoom controls ── */
    function getFitScale(){
        if(!originalImg)return 1;
        var container=canvas.parentElement.parentElement;
        var maxW=container.clientWidth-32;
        var maxH=container.clientHeight-32;
        return Math.min(maxW/originalImg.width,maxH/originalImg.height,1);
    }
    function applyZoom(pct){
        zoomLevel=pct;
        if(pct===0){zoomLabel.textContent='Fit';}
        else{zoomLabel.textContent=pct+'%';}
        fitAndDraw();
    }
    zoomInBtn.addEventListener('click',function(){
        if(!originalImg)return;
        var cur=zoomLevel===0?Math.round(getFitScale()*100):zoomLevel;
        for(var i=0;i<ZOOM_STEPS.length;i++){if(ZOOM_STEPS[i]>cur){applyZoom(ZOOM_STEPS[i]);return;}}
    });
    zoomOutBtn.addEventListener('click',function(){
        if(!originalImg)return;
        var cur=zoomLevel===0?Math.round(getFitScale()*100):zoomLevel;
        for(var i=ZOOM_STEPS.length-1;i>=0;i--){if(ZOOM_STEPS[i]<cur){applyZoom(ZOOM_STEPS[i]);return;}}
    });
    zoomFitBtn.addEventListener('click',function(){applyZoom(0);});
    document.querySelector('.canvas-area').addEventListener('wheel',function(e){
        if(!originalImg)return;
        if(!e.ctrlKey&&!e.metaKey)return;
        e.preventDefault();
        var cur=zoomLevel===0?Math.round(getFitScale()*100):zoomLevel;
        if(e.deltaY<0){for(var i=0;i<ZOOM_STEPS.length;i++){if(ZOOM_STEPS[i]>cur){applyZoom(ZOOM_STEPS[i]);return;}}}
        else{for(var i=ZOOM_STEPS.length-1;i>=0;i--){if(ZOOM_STEPS[i]<cur){applyZoom(ZOOM_STEPS[i]);return;}}}
    },{passive:false});

    /* ── Drawing ── */
    function fitAndDraw(){
        var img=(showProcessed&&processedImg)?processedImg:originalImg;
        if(!img)return;
        canvas.width=img.width;canvas.height=img.height;

        var scale;
        if(zoomLevel===0){
            scale=getFitScale();
        }else{
            scale=zoomLevel/100;
        }
        zoomFitScale=scale;
        canvas.style.width=Math.floor(img.width*scale)+'px';
        canvas.style.height=Math.floor(img.height*scale)+'px';

        ctx.clearRect(0,0,canvas.width,canvas.height);
        if(checkerCb.checked)drawCheckerboard();
        ctx.drawImage(img,0,0);

        if(!showProcessed){
            if(previewCb.checked&&previewOverlay){
                /* Overlay with both red (matched) and blue (protected) */
                var ovTmp=document.createElement('canvas');
                ovTmp.width=canvas.width;ovTmp.height=canvas.height;
                ovTmp.getContext('2d').putImageData(previewOverlay,0,0);
                ctx.drawImage(ovTmp,0,0);
            }
            /* Always show real-time mask tint so brush strokes are visible immediately */
            drawMaskTint();
        }
        syncOverlay();
    }

    function drawMaskTint(){
        if(maskCanvas.width===0||maskCanvas.height===0)return;
        var tmp=document.createElement('canvas');
        tmp.width=maskCanvas.width;tmp.height=maskCanvas.height;
        var tc=tmp.getContext('2d');
        tc.fillStyle='rgba(60,120,255,0.25)';
        tc.fillRect(0,0,tmp.width,tmp.height);
        tc.globalCompositeOperation='destination-in';
        tc.drawImage(maskCanvas,0,0);
        ctx.drawImage(tmp,0,0);
    }

    function drawCheckerboard(){
        var s=12,cols=Math.ceil(canvas.width/s),rows=Math.ceil(canvas.height/s);
        for(var r=0;r<rows;r++){
            for(var c=0;c<cols;c++){
                ctx.fillStyle=((c+r)%2===0)?'#e0e0e0':'#ffffff';
                ctx.fillRect(c*s,r*s,s,s);
            }
        }
    }

    function setStatus(text){
        if(text){statusEl.textContent=text;statusEl.style.display='block';}
        else{statusEl.style.display='none';}
    }

    window.addEventListener('resize',function(){fitAndDraw();});
    renderColorList();
})();
</script>
</body>
</html>`;
    }
}

/* ------------------------------------------------------------------ */
function getNonce(): string {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    let nonce = '';
    for (let i = 0; i < 32; i++) {
        nonce += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return nonce;
}

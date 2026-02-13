import * as vscode from 'vscode';
import * as cp from 'child_process';
import * as path from 'path';
import * as fs from 'fs';

export class MattingPanel {
    public static currentPanel: MattingPanel | undefined;
    private static readonly viewType = 'stickerMatting';

    private readonly _panel: vscode.WebviewPanel;
    private readonly _context: vscode.ExtensionContext;
    private _imageUri: vscode.Uri;
    private _pythonPath: string;
    private _disposables: vscode.Disposable[] = [];

    /* ------------------------------------------------------------------ */
    /*  Public API                                                         */
    /* ------------------------------------------------------------------ */

    public static createOrShow(context: vscode.ExtensionContext, imageUri: vscode.Uri, pythonPath: string) {
        const column = vscode.ViewColumn.One;

        if (MattingPanel.currentPanel) {
            MattingPanel.currentPanel._panel.reveal(column);
            MattingPanel.currentPanel._updateImage(imageUri);
            return;
        }

        const panel = vscode.window.createWebviewPanel(
            MattingPanel.viewType,
            `Matting: ${path.basename(imageUri.fsPath)}`,
            column,
            { enableScripts: true, retainContextWhenHidden: true }
        );

        MattingPanel.currentPanel = new MattingPanel(panel, context, imageUri, pythonPath);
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
    ) {
        this._panel = panel;
        this._context = context;
        this._imageUri = imageUri;
        this._pythonPath = pythonPath;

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
                break;
            case 'apply':
                this._runMatting(msg.colors, msg.tolerance, msg.feather);
                break;
            case 'save':
                await this._saveResult(msg.dataUrl);
                break;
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
.canvas-area{flex:1;display:flex;align-items:center;justify-content:center;overflow:auto;padding:16px;background:var(--vscode-editor-background)}
canvas{cursor:crosshair;display:block;border:1px solid var(--vscode-panel-border);box-shadow:0 2px 8px rgba(0,0,0,.25)}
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
    <canvas id="canvas"></canvas>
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

    var originalImg=null;
    var processedImg=null;
    var showProcessed=false;
    var pickedColors=[];  /* {r,g,b,hex,enabled} */

    var offCanvas=document.createElement('canvas');
    var offCtx=offCanvas.getContext('2d',{willReadFrequently:true});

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
                offCanvas.width=img.width;
                offCanvas.height=img.height;
                offCtx.drawImage(img,0,0);
                fitAndDraw();
                saveBtn.disabled=true;
                setStatus('Image loaded ('+img.width+'\\u00d7'+img.height+'). Click to pick colors.');
            };
            img.src=msg.dataUrl;
        }else if(msg.command==='result'){
            var img2=new Image();
            img2.onload=function(){
                processedImg=img2;
                showProcessed=true;
                fitAndDraw();
                saveBtn.disabled=false;
                applyBtn.disabled=false;
            };
            img2.src=msg.dataUrl;
        }else if(msg.command==='status'){
            setStatus(msg.text);
            if(!msg.busy)updateApplyBtn();
        }
    });

    /* ── Canvas click → pick color ── */
    canvas.addEventListener('click',function(e){
        if(!originalImg)return;
        var rect=canvas.getBoundingClientRect();
        var scaleX=canvas.width/rect.width;
        var scaleY=canvas.height/rect.height;
        var x=Math.floor((e.clientX-rect.left)*scaleX);
        var y=Math.floor((e.clientY-rect.top)*scaleY);
        if(x<0||x>=canvas.width||y<0||y>=canvas.height)return;

        var px=offCtx.getImageData(x,y,1,1).data;
        var r=px[0],g=px[1],b=px[2];
        var hex='#'+toHex(r)+toHex(g)+toHex(b);

        for(var i=0;i<pickedColors.length;i++){
            if(pickedColors[i].hex===hex)return;
        }
        pickedColors.push({r:r,g:g,b:b,hex:hex,enabled:true});
        renderColorList();
        updateApplyBtn();
        clearColorsBtn.classList.remove('hidden');
        schedulePreview();
    });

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
            cb.type='checkbox';
            cb.className='color-cb';
            cb.checked=c.enabled;
            cb.setAttribute('data-index',String(i));
            cb.addEventListener('change',function(ev){
                ev.stopPropagation();
                var idx=parseInt(this.getAttribute('data-index'));
                pickedColors[idx].enabled=this.checked;
                renderColorList();
                updateApplyBtn();
                schedulePreview();
            });

            var sw=document.createElement('div');
            sw.className='swatch-sm';
            sw.style.backgroundColor=c.hex;

            var lbl=document.createElement('span');
            lbl.className='hex-label';
            lbl.textContent=c.hex.toUpperCase()+' ('+c.r+','+c.g+','+c.b+')';

            var btn=document.createElement('button');
            btn.className='remove-btn';
            btn.textContent='\\u00d7';
            btn.setAttribute('data-index',String(i));
            btn.addEventListener('click',function(ev){
                ev.stopPropagation();
                var idx=parseInt(this.getAttribute('data-index'));
                pickedColors.splice(idx,1);
                renderColorList();
                updateApplyBtn();
                schedulePreview();
            });

            item.appendChild(cb);
            item.appendChild(sw);
            item.appendChild(lbl);
            item.appendChild(btn);
            colorListEl.appendChild(item);
        });
    }

    function updateApplyBtn(){
        var hasEnabled=pickedColors.some(function(c){return c.enabled;});
        applyBtn.disabled=!hasEnabled;
    }

    clearColorsBtn.addEventListener('click',function(){
        pickedColors=[];
        renderColorList();
        applyBtn.disabled=true;
        schedulePreview();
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
        var colors=enabled.map(function(c){return c.hex;}).join(',');
        vscode.postMessage({
            command:'apply',
            colors:colors,
            tolerance:parseInt(toleranceSlider.value),
            feather:parseInt(featherSlider.value)
        });
    });

    saveBtn.addEventListener('click',function(){
        if(!processedImg)return;
        vscode.postMessage({command:'save',dataUrl:processedImg.src});
    });

    resetBtn.addEventListener('click',function(){
        processedImg=null;
        showProcessed=false;
        pickedColors=[];
        previewOverlay=null;
        renderColorList();
        applyBtn.disabled=true;
        saveBtn.disabled=true;
        fitAndDraw();
        setStatus('Reset. Click to pick new colors.');
    });

    /* ── Preview overlay ── */
    var previewOverlay=null; /* ImageData or null */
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
        var overlay=ctx.createImageData(w,h);
        var od=overlay.data;
        var tol=parseFloat(toleranceSlider.value);
        var feath=parseFloat(featherSlider.value);

        for(var p=0;p<w*h;p++){
            var idx=p*4;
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
            /* matched pixels → red tint overlay */
            var strength=1.0-minAlpha;
            if(strength>0.01){
                od[idx]=255;   /* R */
                od[idx+1]=60;  /* G */
                od[idx+2]=60;  /* B */
                od[idx+3]=Math.round(strength*140); /* A */
            }
        }
        previewOverlay=overlay;
        fitAndDraw();
    }

    /* ── Drawing ── */
    function fitAndDraw(){
        var img=(showProcessed&&processedImg)?processedImg:originalImg;
        if(!img)return;
        canvas.width=img.width;
        canvas.height=img.height;

        var container=canvas.parentElement;
        var maxW=container.clientWidth-32;
        var maxH=container.clientHeight-32;
        var scale=Math.min(maxW/img.width,maxH/img.height,1);
        canvas.style.width=Math.floor(img.width*scale)+'px';
        canvas.style.height=Math.floor(img.height*scale)+'px';

        ctx.clearRect(0,0,canvas.width,canvas.height);
        if(checkerCb.checked)drawCheckerboard();
        ctx.drawImage(img,0,0);

        /* draw preview overlay */
        if(previewCb.checked&&previewOverlay&&!showProcessed){
            ctx.putImageData(previewOverlay,0,0);
            /* redraw original underneath where overlay is transparent */
            /* Use a temp canvas to composite properly */
            var tmp=document.createElement('canvas');
            tmp.width=canvas.width;tmp.height=canvas.height;
            var tctx=tmp.getContext('2d');
            if(checkerCb.checked){
                var s=12,cols=Math.ceil(tmp.width/s),rows=Math.ceil(tmp.height/s);
                for(var rr=0;rr<rows;rr++){for(var cc=0;cc<cols;cc++){
                    tctx.fillStyle=((cc+rr)%2===0)?'#e0e0e0':'#ffffff';
                    tctx.fillRect(cc*s,rr*s,s,s);
                }}
            }
            tctx.drawImage(img,0,0);
            tctx.globalAlpha=1;
            tctx.drawImage(canvas,0,0);
            ctx.clearRect(0,0,canvas.width,canvas.height);
            ctx.drawImage(tmp,0,0);
        }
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

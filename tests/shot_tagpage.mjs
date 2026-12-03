/* 截图打标页，看现在到底多丑 */
'use strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const PORT = 4275, CDP = 9331;
const OUT = 'temp_qa';
fs.mkdirSync(OUT, { recursive: true });

const srv = spawn(process.execPath, ['tools/dev/staticsrv.cjs', 'www', String(PORT)], { stdio: 'ignore' });
const e = spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', [
    '--remote-debugging-port=' + CDP, '--headless=new', '--no-first-run', '--no-default-browser-check',
    '--user-data-dir=' + process.env.TEMP + '/edge_tagshot', '--window-size=420,900',
    'http://127.0.0.1:' + PORT + '/index.html',
], { stdio: 'ignore' });

let ws, id = 0; const pend = new Map();
const shot = async (name) => {
    const r = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(OUT + '/' + name + '.png', Buffer.from(r.data, 'base64'));
    console.log('shot ' + name);
};

let send;
try {
    let list;
    for (let i = 0; i < 40; i++) {
        try { list = await (await fetch('http://127.0.0.1:' + CDP + '/json/list')).json(); if (list.find(t => t.type === 'page' && t.url.includes(String(PORT)))) break; } catch { }
        await new Promise(r => setTimeout(r, 400));
    }
    const pg = list.find(t => t.type === 'page' && t.url.includes(String(PORT)));
    ws = new WebSocket(pg.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    ws.onmessage = ev => { const m = JSON.parse(ev.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m.result); pend.delete(m.id); } };
    send = (me, pa = {}) => new Promise(res => { const mid = ++id; pend.set(mid, res); ws.send(JSON.stringify({ id: mid, method: me, params: pa })); });
    const q = async expr => {
        const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
        if (r?.exceptionDetails) return 'EXC ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text);
        return r.result?.value;
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await new Promise(r => setTimeout(r, 2600));

    /* 造卡组 + 直接调打标页 */
    const prep = await q(`(async function(){
      try {
        localStorage.clear();
        var g = window.CCG.create('测试角色库');
        window.CCG.saveData(g.id, { schema:'moyutai.charcards.v2', cards:[
          {id:'c1',name:'小圆'},{id:'c2',name:'晓美焰'},{id:'c3',name:'巴麻美'},
          {id:'c4',name:'沙耶香'},{id:'c5',name:'杏子'}
        ]});
        var cv = document.createElement('canvas'); cv.width = 720; cv.height = 1280;
        var cx = cv.getContext('2d');
        var grd = cx.createLinearGradient(0,0,720,1280);
        grd.addColorStop(0,'#2b3550'); grd.addColorStop(1,'#6d4a7a');
        cx.fillStyle = grd; cx.fillRect(0,0,720,1280);
        cx.fillStyle = 'rgba(255,255,255,.85)'; cx.font = 'bold 48px sans-serif';
        cx.fillText('测试帧', 60, 140);
        window.__img.openTagMode({
          project:'shotTest', seg:'seg001', frame:3, at:12.5, kind:'char_ref',
          cards: window.CCG.get(g.id), frameCanvas: cv,
          onDone: function(){}, onCancel: function(){}
        });
        await new Promise(function(r){ setTimeout(r, 900); });
        return 'ok';
      } catch(err) { return 'ERR ' + (err && err.stack || err); }
    })()`);
    console.log('prep: ' + prep);
    await new Promise(r => setTimeout(r, 600));
    await shot('tag_current');

    /* 打开角色卡弹层 */
    const p2 = await q(`(async function(){
      try {
        var gs = [].slice.call(document.querySelectorAll('.img-grp'));
        var g = gs.filter(function(x){ return /角色/.test(x.textContent) && x.querySelector('.ico'); })[0];
        if (!g) return 'NO_BTN';
        g.click();
        await new Promise(function(r){ setTimeout(r, 600); });
        return 'clicked';
      } catch(e) { return 'ERR ' + e.message; }
    })()`);
    console.log('picker: ' + p2);
    await new Promise(r => setTimeout(r, 500));
    await shot('tag_picker');

    /* 看弹层 HTML 结构 */
    const info = await q(`(function(){
      var m = document.querySelector('.cgm-mask');
      if (!m) return 'NO_MASK';
      var out = { maskCls: m.className };
      var box = m.querySelector('.cgm-card') || m.firstElementChild;
      out.boxCls = box ? box.className : null;
      out.text = m.textContent.slice(0, 300);
      out.inputs = m.querySelectorAll('input').length;
      out.imgs = m.querySelectorAll('img').length;
      out.btns = m.querySelectorAll('button,.cgm-item,.cg-item').length;
      return JSON.stringify(out);
    })()`);
    console.log('picker dom: ' + info);

} catch (err) {
    console.log('FATAL ' + (err && err.stack || err));
} finally {
    try { ws && ws.close(); } catch { }
    try { e.kill(); } catch { }
    try { srv.kill(); } catch { }
}

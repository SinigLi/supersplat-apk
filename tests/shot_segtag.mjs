/* 截屏「段 · 角色打标」面板（openSegTagEditor） */
'use strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const PORT = 4276, CDP = 9332;
const srv = spawn(process.execPath, ['tools/dev/staticsrv.cjs', 'www', String(PORT)], { stdio: 'ignore' });
const e = spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', [
    '--remote-debugging-port=' + CDP, '--headless=new', '--no-first-run', '--no-default-browser-check',
    '--user-data-dir=' + process.env.TEMP + '/edge_segshot', '--window-size=420,900',
    'http://127.0.0.1:' + PORT + '/index.html',
], { stdio: 'ignore' });

let ws, id = 0; const pend = new Map();
let send;
const OUT = 'F:/openclawhome/openclaw/fullstack_workspace/temp/tagshots';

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

    const prep = await q(`(async function(){
      try {
        localStorage.clear();
        var g = window.CCG.create('\\u6d4b\\u8bd5\\u89d2\\u8272\\u5e93');
        window.CCG.saveData(g.id, { schema:'moyutai.charcards.v2', cards:[
          {id:'c1',name:'\\u5c0f\\u5706'},{id:'c2',name:'\\u6653\\u7f8e\\u7130'},{id:'c3',name:'\\u5df4\\u9ebb\\u7f8e'},
          {id:'c4',name:'\\u6c99\\u8036\\u9999'},{id:'c5',name:'\\u674f\\u5b50'},{id:'c6',name:'\\u4f50\\u4ed3\\u5175\\u4ec7'}
        ]});
        var L = window.__avLogic, AV = window.__av;
        L.saveMeta({ name:'segShot', mode:'audio', folderUri:'content://mock/s', charGroupRef: g.id });
        L.saveMarks('segShot', { version:1, marks:[] });
        await AV.open('segShot');
        await new Promise(function(r){ setTimeout(r, 900); });
        var an = {};
        for (var i = 1; i <= 8; i++) an[String(i)] = {
          start_seconds: i*4, duration: 3.05, speaker: i<=4?'S01':'S02',
          text: '\\u8fd9\\u662f\\u7b2c' + i + '\\u6bb5\\u53f0\\u8bcd\\uff0c\\u6d4b\\u8bd5\\u7528\\u7684'
        };
        AV._S.meta.segAnchors = an;
        AV._S.meta.charGroupRef = g.id;
        /* curSeg() 需要 files 才能取到当前段；截图不需要真音频 */
        AV._S.files = [];
        for (var q = 1; q <= 8; q++) {
          AV._S.files.push({ seq: q, label: String(q), name: q + '.mp3', uri: 'content://mock/' + q, dur: 12 });
        }
        /* 打开段打标面板 */
        var btns = [].slice.call(document.querySelectorAll('.av-top-btn, button'));
        return JSON.stringify({
          opened: AV._S.project,
          hasCards: (window.__avLogic.loadChars ? 1 : 0)
        });
      } catch(err) { return 'ERR ' + (err && err.stack || err); }
    })()`);
    console.log('prep: ' + prep);
    await new Promise(r => setTimeout(r, 500));

    const opened = await q(`(async function(){
      try {
        var L = window.__avLogic, AV = window.__av;
        /* 直接调段打标：先选第一段 */
        AV._S.cur = 0;
        /* 找到「角色」打标入口：模拟点击行为 */
        var b = [].slice.call(document.querySelectorAll('.av-ovl-btn, button')).filter(function(x){
          return (x.textContent || '').indexOf('\u89d2\u8272\u6253\u6807') >= 0;
        });
        if (b.length) { b[0].click(); await new Promise(function(r){ setTimeout(r, 700); }); }
        var sheets = document.querySelectorAll('.cgm-sheet.open');
        return JSON.stringify({ btnCount: b.length, sheets: sheets.length, cur: AV._S.cur,
          files: AV._S.files.length,
          text: sheets.length ? sheets[0].textContent.slice(0,200) : null });
      } catch(e) { return 'ERR ' + e.message; }
    })()`);
    console.log('open: ' + opened);
    await new Promise(r => setTimeout(r, 400));

    const r1 = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(OUT + '/seg_tag_current.png', Buffer.from(r1.data, 'base64'));
    console.log('shot seg_tag_current');

    /* 选中两个角色 → 看 chip 形态 */
    const picked = await q(`(async function(){
      try {
        var sheet = document.querySelector('.cgm-sheet.open');
        if (!sheet) return 'ERR no sheet';
        var sel = sheet.querySelector('select.avs-addsel');
        if (!sel) return 'ERR no select';
        for (var n = 0; n < 2; n++) {
          var opt = [].slice.call(sel.options).filter(function(o){ return o.value; })[0];
          if (!opt) break;
          sel.value = opt.value;
          sel.dispatchEvent(new Event('change'));
          await new Promise(function(r){ setTimeout(r, 120); });
        }
        return JSON.stringify({ chips: sheet.querySelectorAll('.avs-chip').length,
          chipText: [].slice.call(sheet.querySelectorAll('.avs-chip-name')).map(function(x){return x.textContent;}) });
      } catch(e) { return 'ERR ' + e.message; }
    })()`);
    console.log('picked: ' + picked);
    await new Promise(r => setTimeout(r, 400));
    const r2 = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(OUT + '/seg_tag_picked.png', Buffer.from(r2.data, 'base64'));
    console.log('shot seg_tag_picked');

} catch (err) {
    console.log('FATAL ' + (err && err.stack || err));
} finally {
    try { ws && ws.close(); } catch { }
    try { e.kill(); } catch { }
    try { srv.kill(); } catch { }
}

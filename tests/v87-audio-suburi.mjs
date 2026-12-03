/* v87：音频自动命中 audio/vocals 后，媒体服务器必须索引那个子目录
 *
 * 老板 12:44 真机日志：
 *   audio/ 自动命中 audio/vocals 共 28 个音频     <- 发现对了
 *   listFiles n=28 (from audio/vocals)            <- 列表对了
 *   viz ERR seg001_vocals.wav Unable to decode audio data   <- 但解码失败
 *
 * 原因：startServer() 只给 clips/ 传了 subUri，audio 没传。
 * 原生索引扫的是工程根目录（里面只有 audio/ 和 clips/ 两个文件夹），
 * 一个 wav 都没进索引；页面按 seg001_vocals.wav 请求得 404 "not found"，
 * 拿这段文本去 decodeAudioData 当然失败。
 * 11:14 那轮手动选了 audio/vocals，folderUri 本身就是那一层，所以没暴露。
 */
'use strict';
import { spawn } from 'node:child_process';

const PORT = 4262, CDP = 9318;
const srv = spawn(process.execPath, ['tools/dev/staticsrv.cjs', 'www', String(PORT)], { stdio: 'ignore' });
const e = spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', [
    '--remote-debugging-port=' + CDP, '--headless=new', '--no-first-run', '--no-default-browser-check',
    '--user-data-dir=' + process.env.TEMP + '/edge_v87_suburi', '--window-size=420,900',
    'http://127.0.0.1:' + PORT + '/index.html',
], { stdio: 'ignore' });

let ws, id = 0; const pend = new Map();
let pass = 0, fail = 0;
const check = (n, c, ex) => { if (c) { pass++; console.log('PASS ' + n + (ex ? ' | ' + ex : '')); } else { fail++; console.log('FAIL ' + n + (ex ? ' | ' + ex : '')); } };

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
    const send = (me, pa = {}) => new Promise(res => { const mid = ++id; pend.set(mid, res); ws.send(JSON.stringify({ id: mid, method: me, params: pa })); });
    const q = async expr => {
        const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
        if (r?.exceptionDetails) console.log('  [eval exception] ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
        return r.result?.value;
    };
    await send('Runtime.enable');
    await new Promise(r => setTimeout(r, 2400));

    /* 桩住原生层，记录 start 收到的参数 */
    const out = await q(`(async function(){
      try {
        var rec = { startArgs: [], listIn: [] };
        var CSV = '\\u5e8f\\u53f7,\\u5f00\\u59cb\\u65f6\\u95f4,\\u7ed3\\u675f\\u65f6\\u95f4,\\u8bf4\\u8bdd\\u4eba,\\u6587\\u672c\\n' +
          '1,00:00:01.00,00:00:04.00,S01,a\\n2,00:00:04.00,00:00:07.00,S01,b\\n';
        var stub = {
          listFiles: function(a){
            /* 选的是工程根目录：只有两个文件夹，没有任何媒体 */
            return Promise.resolve({ files: [
              { name:'audio',  size:0, dir:true },
              { name:'clips',  size:0, dir:true }
            ], hasClips:true, clipsUri:'content://mock/clips', clipsName:'clips', clipsCount:94,
               hasAudio:true, audioUri:'content://mock/audio_vocals', audioName:'audio/vocals', audioCount:28 });
          },
          listFilesIn: function(a){
            rec.listIn.push((a && a.uri) || null);
            if (a.uri === 'content://mock/audio_vocals') {
              var f = [];
              for (var i = 1; i <= 28; i++) f.push({ name:'seg' + ('00'+i).slice(-3) + '_vocals.wav', size: 538098, dir:false });
              return Promise.resolve({ files: f });
            }
            return Promise.resolve({ files: [] });
          },
          readText: function(){ return Promise.resolve({ text: CSV, charset:'utf-8', bytes: 200 }); },
          findSiblingCsv: function(){ return Promise.resolve({ found:true, uri:'content://mock/csv', name:'\\u5207\\u5206\\u6e05\\u5355.csv', where:'parent' }); },
          start: function(a){ rec.startArgs.push({ uri: a && a.uri, subUri: a && a.subUri }); return Promise.resolve({ port: 34567 }); },
          stop: function(){ return Promise.resolve(); }
        };
        window.Capacitor = window.Capacitor || {};
        window.Capacitor.Plugins = window.Capacitor.Plugins || {};
        window.Capacitor.Plugins.MediaServer = stub;
        window.__rec = rec;

        var L = window.__avLogic, AV = window.__av;
        L.saveMeta({ name:'rootpick', mode:'audio', folderUri:'content://mock/PROJECT_ROOT' });
        L.saveMarks('rootpick', { version:1, marks:[] });
        await AV.open('rootpick');
        await new Promise(function(r){ setTimeout(r, 1600); });

        return JSON.stringify({
          startArgs: rec.startArgs,
          listIn: rec.listIn,
          files: AV._S.files.length,
          audioUri: AV._S.meta.audioUri || null,
          usedClips: !!AV._S.meta.usedClips
        });
      } catch (err) { return 'ERR ' + (err && err.stack || err); }
    })()`);
    console.log('=== subUri 传递 ===');
    console.log(out);
    const R = out && out.startsWith('{') ? JSON.parse(out) : null;

    check('索引了 audio/vocals 子目录', !!(R && R.listIn.indexOf('content://mock/audio_vocals') >= 0), JSON.stringify(R && R.listIn));
    check('start() 收到 subUri = audioUri', !!(R && R.startArgs[0] && R.startArgs[0].subUri === 'content://mock/audio_vocals'),
        JSON.stringify(R && R.startArgs));
    check('音频工程没有误用 clips/', !!(R && R.startArgs[0] && R.startArgs[0].subUri !== 'content://mock/clips'));
    check('列出 28 个音频', !!(R && R.files === 28), String(R && R.files));

    /* ---- 换目录后 audioUri 必须被清掉，不能带着旧值 ---- */
    const out2 = await q(`(async function(){
      try {
        var rec = window.__rec;
        rec.startArgs.length = 0;
        /* 换成没有 audio/ 的目录 */
        window.Capacitor.Plugins.MediaServer.listFiles = function(){
          return Promise.resolve({ files: [ { name:'a.wav', size:100, dir:false } ], hasClips:false });
        };
        window.__av._S.meta.folderUri = 'content://mock/PLAIN_DIR';
        await window.__av._refreshFolder();
        await new Promise(function(r){ setTimeout(r, 900); });
        return JSON.stringify({
          started: rec.startArgs,
          audioUri: window.__av._S.meta.audioUri || null,
          audioName: window.__av._S.meta.audioName || null
        });
      } catch (err) { return 'ERR ' + (err && err.stack || err); }
    })()`);
    console.log('=== 换目录清理 ===');
    console.log(out2);
    const R2 = out2 && out2.startsWith('{') ? JSON.parse(out2) : null;
    check('换目录后清掉 audioUri', !!(R2 && !R2.audioUri), String(R2 && R2.audioUri));
    check('换目录后 start 不再带旧 subUri', !!(R2 && R2.started.length && !R2.started[0].subUri),
        JSON.stringify(R2 && R2.started));

} catch (err) {
    fail++; console.log('FATAL ' + (err && err.stack || err));
} finally {
    try { ws && ws.close(); } catch { }
    try { e.kill(); } catch { }
    try { srv.kill(); } catch { }
}
console.log('\nv87-audio-suburi: ' + pass + '/' + (pass + fail) + ' === ' + (fail ? 'FAIL' : 'ALL PASS') + ' ===');
process.exit(fail ? 1 : 0);

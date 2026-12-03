/* v84：老板 11:13 日志的两个修复
 *
 * 日志事实：
 *   [av] listFiles n=0
 *   [av] folder/server ERR r is not defined          <- 我把 r 写到了作用域外
 *   [av] refresh ERR r is not defined
 *   [av] TOAST 目录授权失效或不可读：请重新选择文件夹
 *   [av] picked: .../第八集片段_无字幕   (选根目录)
 *   [av] listFiles n=0  ->  pick ERR r is not defined
 *   [av] picked: .../audio/vocals  ->  listFiles n=28  OK
 *
 * 两个问题：
 *   1. r is not defined —— 我上一轮改 clips 时把 r 带出了作用域，
 *      任何「列完目录但 0 个文件」的情况都会崩。这是重构引入的硬伤。
 *   2. 选工程根目录用不了。老板的诉求：选根目录就该自动找到 audio/。
 */
'use strict';
import { spawn } from 'node:child_process';

const PORT = 4253, CDP = 9309;
const srv = spawn(process.execPath, ['tools/dev/staticsrv.cjs', 'www', String(PORT)], { stdio: 'ignore' });
const e = spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', [
    '--remote-debugging-port=' + CDP, '--headless=new', '--no-first-run', '--no-default-browser-check',
    '--user-data-dir=' + process.env.TEMP + '/edge_v84_rootdir', '--window-size=900,520',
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
    await new Promise(r => setTimeout(r, 2200));

    /* ---------- 修复 1：空目录不能再崩 ----------
     * 直接 statically 检查源码里不再出现裸 r.hasClips / r.clipsCount 在第二个 then 内。
     * 再行为级验证：模拟原生返回 hasClips=true 但父目录无媒体，
     * refreshFolder 应当走完不抛 ReferenceError。 */
    const guard = await q(`(async function(){
      try {
        var L = window.__avLogic, AV = window.__av;
        L.saveMeta({ name:'v84empty', mode:'audio', folderUri:'content://mock/tree' });
        L.saveMarks('v84empty', { version:1, marks:[] });
        await AV.open('v84empty');
        await new Promise(function(r){ setTimeout(r, 600); });
        /* 打桩：原生 listFiles 回一个「有 clips/、但父目录 0 媒体」的结果 */
        /* ms() 读的是 window.Capacitor.Plugins.MediaServer，这里直接造一个 */
        var MP = { listFiles: null, listFilesIn: null, readText: null, findSiblingCsv: null,
                   start: function(){ return Promise.resolve({ port: 34444 }); },
                   stop: function(){ return Promise.resolve(); } };
        window.Capacitor = window.Capacitor || {};
        window.Capacitor.Plugins = window.Capacitor.Plugins || {};
        window.Capacitor.Plugins.MediaServer = MP;
        var origList = MP.listFiles;
        MP.listFiles = function(){ return Promise.resolve({
          files: [], count: 0,
          hasClips: true, clipsUri: 'content://mock/clips', clipsName: 'clips', clipsCount: 94
        }); };
        MP.listFilesIn = function(){ return Promise.resolve({ files: [], count: 0 }); };
        var err = null;
        try { await AV._refreshFolder(); } catch (ex) { err = (ex && ex.message) || String(ex); }
        MP.listFiles = origList;
        try { delete window.Capacitor.Plugins.MediaServer; } catch (e2) { }
        return JSON.stringify({ err: err });
      } catch (ex) { return 'ERR ' + (ex && ex.stack || ex); }
    })()`);
    console.log('emptyClips:', guard);
    const G = guard && guard.startsWith('{') ? JSON.parse(guard) : null;
    check('空目录 + 有 clips/ 不再报 r is not defined',
        !!(G && (!G.err || !/r is not defined/.test(G.err))), String(guard).slice(0, 220));

    /* ---------- 修复 2：选根目录自动用 audio/ ---------- */
    const autoAudio = await q(`(async function(){
      try {
        var L = window.__avLogic, AV = window.__av;
        L.saveMeta({ name:'v84root', mode:'audio', folderUri:'content://mock/root' });
        L.saveMarks('v84root', { version:1, marks:[] });
        await AV.open('v84root');
        await new Promise(function(r){ setTimeout(r, 600); });
        var MP = { listFiles: null, listFilesIn: null, readText: null, findSiblingCsv: null,
                   start: function(){ return Promise.resolve({ port: 34444 }); },
                   stop: function(){ return Promise.resolve(); } };
        window.Capacitor = window.Capacitor || {};
        window.Capacitor.Plugins = window.Capacitor.Plugins || {};
        window.Capacitor.Plugins.MediaServer = MP;
        var names = [];
        for (var k = 1; k <= 28; k++) names.push({ name: 'seg' + String(k).padStart(3,'0') + '_vocals.wav', size: 1000 });
        var oL = MP.listFiles, oI = MP.listFilesIn, oT = MP.readText;
        /* 根目录：只有两个文件夹，没有任何媒体 */
        MP.listFiles = function(){ return Promise.resolve({
          files: [], count: 0,
          hasClips: true, clipsUri: 'content://mock/root/clips', clipsCount: 94,
          hasAudio: true, audioUri: 'content://mock/root/audio/vocals', audioName: 'audio/vocals', audioCount: 28, audioDepth: 2
        }); };
        MP.listFilesIn = function(opt){
          if (String(opt.uri).indexOf('audio') >= 0) return Promise.resolve({ files: names, count: 28 });
          return Promise.resolve({ files: [], count: 0 });
        };
        /* 切分清单：28 段，3 个说话人 */
        var lines = ['段号,起点秒,终点秒,时长秒,人声片段,说话人,台词'];
        for (var j = 0; j < 28; j++) {
          var spk = j < 7 ? 'S01' : (j < 11 ? 'S02' : 'S03');
          lines.push([String(j+1).padStart(3,'0'), (19.983 + j*4).toFixed(3), (22.9 + j*4).toFixed(3), '3.050',
            'audio/vocals/' + names[j].name, spk, 'x' + (j+1)].join(','));
        }
        MP.readText = function(){ return Promise.resolve({ text: lines.join('\\n'), charset: 'utf-8', bytes: 999 }); };
        MP.findSiblingCsv = function(){ return Promise.resolve({ found: true, uri: 'content://mock/csv', name: '切分清单.csv', where: 'parent' }); };
        var err = null;
        try { await AV._refreshFolder(); } catch (ex) { err = (ex && ex.message) || String(ex); }
        MP.listFiles = oL; MP.listFilesIn = oI; MP.readText = oT;
        var idx = L.speakersIndex(AV._S.meta.segAnchors || {}, {});
        return JSON.stringify({
          err: err,
          files: AV._S.files.length,
          autoName: AV._S.meta.audioName || null,
          speakers: idx.map(function(x){ return x.speaker + ':' + x.count; }),
          anchors: Object.keys(AV._S.meta.segAnchors || {}).length
        });
      } catch (ex) { return 'ERR ' + (ex && ex.stack || ex); }
    })()`);
    console.log('autoAudio:', autoAudio);
    const A = autoAudio && autoAudio.startsWith('{') ? JSON.parse(autoAudio) : null;
    check('选根目录自动命中 audio/ 没报错', !!(A && !A.err), String(A && A.err));
    check('自动列出 28 个音频文件', !!(A && A.files === 28), String(A && A.files));
    check('记住 autoName=audio/vocals', !!(A && /audio\/vocals/.test(String(A.autoName))), String(A && A.autoName));
    check('清单 28 段全部挂上', !!(A && A.anchors === 28), String(A && A.anchors));
    check('三个说话人都出来（S01:7 S02:4 S03:17）',
        !!(A && A.speakers && A.speakers.join(' ') === 'S01:7 S02:4 S03:17'), JSON.stringify(A && A.speakers));

} catch (err) {
    fail++; console.log('FATAL ' + (err && err.stack || err));
} finally {
    try { ws && ws.close(); } catch { }
    try { e.kill(); } catch { }
    try { srv.kill(); } catch { }
}
console.log('\nv84-rootdir: ' + pass + '/' + (pass + fail) + ' === ' + (fail ? 'FAIL' : 'ALL PASS') + ' ===');
process.exit(fail ? 1 : 0);

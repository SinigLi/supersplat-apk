/* 老板 2026-12-03 10:04 真机日志复现：工程没关联文件夹时
 *
 * 日志事实：
 *   [av] open(测试音频2) meta=ok folderUri=false
 *   [av] empty ui shown (无关联文件夹)
 *   [av] audioCsv: parse FAIL 清单有 28 行，但没有一段能对上当前目录的文件（检查清单是否属于本工程）
 *
 * 两个毛病：
 *   1. 音频工程空态说「选择视频文件夹」——方向错了
 *   2. 一个文件都没有时，报「清单不属于本工程」——误导，真因是没选文件夹
 */
'use strict';
import { spawn } from 'node:child_process';

const PORT = 4252, CDP = 9308;
const srv = spawn(process.execPath, ['tools/dev/staticsrv.cjs', 'www', String(PORT)], { stdio: 'ignore' });
const e = spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', [
    '--remote-debugging-port=' + CDP, '--headless=new', '--no-first-run', '--no-default-browser-check',
    '--user-data-dir=' + process.env.TEMP + '/edge_v83_empty', '--window-size=900,520',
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

    /* 复现：音频工程，meta 里没有 folderUri */
    const empty = await q(`(async function(){
      try {
        var L = window.__avLogic, AV = window.__av;
        L.saveMeta({ name: 'v83empty', mode: 'audio' });   /* 故意不给 folderUri */
        L.saveMarks('v83empty', { version: 1, marks: [] });
        await AV.open('v83empty');
        await new Promise(function(r){ setTimeout(r, 700); });
        var t = document.querySelector('.av-empty-t');
        var sb = document.querySelector('.av-empty-s');
        var btn = document.getElementById('avEmptyPick');
        return JSON.stringify({
          title: t ? t.textContent : null,
          sub: sb ? sb.textContent : null,
          btn: btn ? btn.textContent : null,
          visible: (function(){ var h=document.querySelector('.av-empty'); return h ? getComputedStyle(h).display : null; })()
        });
      } catch (err) { return 'ERR ' + (err && err.stack || err); }
    })()`);
    console.log('empty(audio):', empty);
    const E1 = empty && empty.startsWith('{') ? JSON.parse(empty) : null;
    check('空态可见', !!(E1 && E1.visible === 'flex'), String(E1 && E1.visible));
    check('音频工程说「还没关联音频文件夹」', !!(E1 && /音频/.test(E1.title) && !/视频/.test(E1.title)), String(E1 && E1.title));
    check('提示说清该选哪一层', !!(E1 && /audio\/vocals/.test(E1.sub)), String(E1 && E1.sub));
    check('按钮说「选择音频文件夹」', !!(E1 && /音频/.test(E1.btn) && !/视频/.test(E1.btn)), String(E1 && E1.btn));

    /* 视频工程空态仍说视频（零回归） */
    const emptyV = await q(`(async function(){
      try {
        var L = window.__avLogic, AV = window.__av;
        L.saveMeta({ name:'v83emptyv', mode:'video' });
        L.saveMarks('v83emptyv', { version:1, marks:[] });
        await AV.open('v83emptyv');
        await new Promise(function(r){ setTimeout(r, 700); });
        var t = document.querySelector('.av-empty-t');
        var btn = document.getElementById('avEmptyPick');
        return JSON.stringify({ title: t ? t.textContent : null, btn: btn ? btn.textContent : null });
      } catch (err) { return 'ERR ' + (err && err.message || err); }
    })()`);
    console.log('empty(video):', emptyV);
    const E2 = emptyV && emptyV.startsWith('{') ? JSON.parse(emptyV) : null;
    check('视频工程仍说「视频文件夹」（零回归）', !!(E2 && /视频/.test(E2.title) && /视频/.test(E2.btn)), String(E2 && E2.title));

    /* 关键：零文件时关联清单，报错必须指向「没选文件夹」而不是「清单不属于本工程」 */
    const reason = await q(`(async function(){
      try {
        var L = window.__avLogic, AV = window.__av;
        var names = [];  /* 空文件列表 —— 正是老板当时的状态 */
        AV._S.files = [];
        var csv = ['段号,起点秒,终点秒,时长秒,人声片段,说话人,台词',
                   '001,19.983,23.033,3.050,audio/vocals/seg001_vocals.wav,S01,x'].join('\\n');
        var r = L.anchorsFromCsv(csv, AV._S.files);
        return JSON.stringify({ ok: r.ok, reason: r.reason });
      } catch (err) { return 'ERR ' + (err && err.message || err); }
    })()`);
    console.log('reason(zero files):', reason);
    const R1 = reason && reason.startsWith('{') ? JSON.parse(reason) : null;
    check('零文件时报「还没有文件」，不甩锅给清单',
        !!(R1 && !R1.ok && /还没有文件/.test(R1.reason) && !/不属于本工程/.test(R1.reason)),
        String(R1 && R1.reason));

    /* 对照：有文件但清单真的不匹配时，仍要说清单不属于本工程 */
    const reason2 = await q(`(async function(){
      try {
        var L = window.__avLogic, AV = window.__av;
        AV._S.files = L.buildFileList(['aaa.wav','bbb.wav'], 'audio');
        var csv = ['段号,起点秒,终点秒,时长秒,人声片段,说话人,台词',
                   '001,19.983,23.033,3.050,audio/vocals/seg001_vocals.wav,S01,x'].join('\\n');
        var r = L.anchorsFromCsv(csv, AV._S.files);
        return JSON.stringify({ ok: r.ok, reason: r.reason });
      } catch (err) { return 'ERR ' + (err && err.message || err); }
    })()`);
    console.log('reason(mismatch):', reason2);
    const R2 = reason2 && reason2.startsWith('{') ? JSON.parse(reason2) : null;
    /* 有文件、清单真不匹配时，仍需引导用户怀疑清单归属
     * （实际文案是「检查清单是否属于本工程」，断言只要求点到「本工程」） */
    check('有文件但清单真不匹配时，仍引导查清单归属',
        !!(R2 && !R2.ok && /属于本工程/.test(R2.reason) && !/还没有文件/.test(R2.reason)),
        String(R2 && R2.reason));

} catch (err) {
    fail++; console.log('FATAL ' + (err && err.stack || err));
} finally {
    try { ws && ws.close(); } catch { }
    try { e.kill(); } catch { }
    try { srv.kill(); } catch { }
}
console.log('\nv83-empty-reason: ' + pass + '/' + (pass + fail) + ' === ' + (fail ? 'FAIL' : 'ALL PASS') + ' ===');
process.exit(fail ? 1 : 0);

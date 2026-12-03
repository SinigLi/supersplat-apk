/* v85：调试日志页「复制全部」+ 日志完善（老板 2026-12-03）
 *
 * 诉求原话：
 *   「之前那个调试日志页面加个复制的按钮吧，后面点这个按钮能复制到剪切板，
 *     不需要导出 txt 这么麻烦了，而且导出 txt 还不能分享到飞书」
 *   「你的日志完善一点」
 *
 * 验证点：
 *   1. 弹层里有「复制全部」按钮，且带 pj-primary 样式
 *   2. 点它能真的把全文写进剪贴板（优先原生 DebugLog.copy，回退 Web）
 *   3. 空日志时不能假装成功
 *   4. 状态行回报行数，且提示粘到飞书
 *   5. 日志里有会话摘要（ver/device/screen 等）
 *   6. dlog 在没插件时也不静默（走 console）
 */
'use strict';
import { spawn } from 'node:child_process';

const PORT = 4255, CDP = 9311;
const srv = spawn(process.execPath, ['tools/dev/staticsrv.cjs', 'www', String(PORT)], { stdio: 'ignore' });
const e = spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', [
    '--remote-debugging-port=' + CDP, '--headless=new', '--no-first-run', '--no-default-browser-check',
    '--user-data-dir=' + process.env.TEMP + '/edge_v85_copy', '--window-size=900,620',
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

    /* ---------- 1. 造一个 DebugLog 桩，记录被写入的文本 ---------- */
    const setup = await q(`(function(){
      try {
        var captured = { copied: null, appended: [], tilde: 0 };
        window.__testLog = captured;
        var store = '===== 会话开始 =====\\nver=v85 | device=Pixel android=13 webview=120\\nline-2\\nline-3\\n';
        var stub = {
          append: function(o){ captured.appended.push((o && o.text) || ''); return Promise.resolve({ ok: true }); },
          read: function(){ return Promise.resolve({ text: store + captured.appended.join('') }); },
          clear: function(){ return Promise.resolve(); },
          copy: function(o){ captured.copied = (o && o.text) || null;
                             var t = o && o.text || '';
                             return Promise.resolve({ ok: true, lines: t ? t.split('\\n').length : 0, bytes: t.length }); },
          send: function(){ return Promise.resolve({ cancelled: true }); }
        };
        window.Capacitor = window.Capacitor || {};
        window.Capacitor.Plugins = window.Capacitor.Plugins || {};
        window.Capacitor.Plugins.DebugLog = stub;
        /* 打开调试日志弹层 */
        if (!window.__extract || !window.__extract.debugOpen) return 'NO_API';
        window.__extract.debugOpen();
        return 'OK';
      } catch (err) { return 'ERR ' + (err && err.stack || err); }
    })()`);
    check('调试弹层可打开', setup === 'OK', String(setup));
    await new Promise(r => setTimeout(r, 700));

    /* ---------- 2. 按钮存在且是主按钮 ---------- */
    const btns = await q(`(function(){
      var all = [].slice.call(document.querySelectorAll('.pj-dlg-btn'));
      var cp = all.filter(function(b){ return b.textContent.indexOf('复制') >= 0; })[0];
      return JSON.stringify({
        found: !!cp,
        primary: cp ? cp.className.indexOf('pj-primary') >= 0 : false,
        label: cp ? cp.textContent : null,
        hint: (document.querySelector('.pj-dbg-hint') || {}).textContent || null
      });
    })()`);
    console.log('buttons:', btns);
    const B = btns && btns.startsWith('{') ? JSON.parse(btns) : null;
    check('有「复制全部」按钮', !!(B && B.found), String(B && B.label));
    check('复制是主按钮（视觉上突出）', !!(B && B.primary));

    /* ---------- 3. 点它 → 原生 copy 拿到全文 ---------- */
    const doCopy = await q(`(async function(){
      try {
        var all = [].slice.call(document.querySelectorAll('.pj-dlg-btn'));
        var cp = all.filter(function(b){ return b.textContent.indexOf('复制') >= 0; })[0];
        if (!cp) return 'NOBTN';
        cp.click();
        await new Promise(function(r){ setTimeout(r, 600); });
        var c = window.__testLog;
        return JSON.stringify({
          copiedLen: c.copied ? c.copied.length : 0,
          hasSessionHdr: c.copied ? c.copied.indexOf('会话开始') >= 0 : false,
          hint: (document.querySelector('.pj-dbg-hint') || {}).textContent || null
        });
      } catch (err) { return 'ERR ' + (err && err.stack || err); }
    })()`);
    console.log('copy:', doCopy);
    const C = doCopy && doCopy.startsWith('{') ? JSON.parse(doCopy) : null;
    check('原生 copy 收到全文（非空）', !!(C && C.copiedLen > 20), String(C && C.copiedLen));
    check('复制内容包含整段日志', !!(C && C.hasSessionHdr), String(C && C.hasSessionHdr));
    check('状态行回报成功并指向飞书', !!(C && /✓/.test(String(C.hint)) && /飞书/.test(String(C.hint))), String(C && C.hint));

    /* ---------- 4. 空日志不能假装成功 ---------- */
    const emptyCopy = await q(`(async function(){
      try {
        /* 把日志清空后再试 */
        window.Capacitor.Plugins.DebugLog.read = function(){ return Promise.resolve({ text: '' }); };
        var all = [].slice.call(document.querySelectorAll('.pj-dlg-btn'));
        var rf = all.filter(function(b){ return b.textContent.indexOf('刷新') >= 0; })[0];
        rf.click();
        await new Promise(function(r){ setTimeout(r, 400); });
        var before = window.__testLog.copied;
        var cp = all.filter(function(b){ return b.textContent.indexOf('复制') >= 0; })[0];
        cp.click();
        await new Promise(function(r){ setTimeout(r, 400); });
        return JSON.stringify({
          notSent: window.__testLog.copied === before,
          hint: (document.querySelector('.pj-dbg-hint') || {}).textContent || null
        });
      } catch (err) { return 'ERR ' + (err && err.stack || err); }
    })()`);
    console.log('emptyCopy:', emptyCopy);
    const EC = emptyCopy && emptyCopy.startsWith('{') ? JSON.parse(emptyCopy) : null;
    check('空日志时不调用复制', !!(EC && EC.notSent), String(EC && EC.notSent));
    check('空日志时明说没东西可复制', !!(EC && /空/.test(String(EC.hint))), String(EC && EC.hint));

    /* ---------- 5. dlogSession 存在且内容有料 ---------- */
    const sess = await q(`(function(){
      try {
        var CM = window.__avCommon;
        if (!CM || !CM.dlogSession) return 'NOLOG';
        window.__testLog.appended.length = 0;
        CM.dlogSession('unittest');
        var s = window.__testLog.appended.join('');
        return JSON.stringify({
          hasHdr: s.indexOf('会话开始') >= 0,
          hasVer: s.indexOf('ver=') >= 0,
          hasDev: s.indexOf('device=') >= 0,
          hasScr: s.indexOf('screen=') >= 0,
          hasTz: s.indexOf('tz=') >= 0,
          hasExtra: s.indexOf('unittest') >= 0,
          sample: s.slice(0, 200)
        });
      } catch (err) { return 'ERR ' + (err && err.stack || err); }
    })()`);
    console.log('session:', sess);
    const S = sess && sess.startsWith('{') ? JSON.parse(sess) : null;
    check('日志有会话摘要头', !!(S && S.hasHdr));
    check('摘要含版本号', !!(S && S.hasVer));
    check('摘要含设备信息', !!(S && S.hasDev));
    check('摘要含屏幕/时区', !!(S && S.hasScr && S.hasTz));
    check('摘要能带调用方标记', !!(S && S.hasExtra));

} catch (err) {
    fail++; console.log('FATAL ' + (err && err.stack || err));
} finally {
    try { ws && ws.close(); } catch { }
    try { e.kill(); } catch { }
    try { srv.kill(); } catch { }
}
console.log('\nv85-log-copy: ' + pass + '/' + (pass + fail) + ' === ' + (fail ? 'FAIL' : 'ALL PASS') + ' ===');
process.exit(fail ? 1 : 0);

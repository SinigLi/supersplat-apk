/* v76 DOM 冒烟：F-19 侧栏弱提示真的被消费（QA 二轮意见收口）
 *
 * QA 的观察是对的：S.rebuildUnknown 原先是只写不读的悬空状态。
 * 这个探针要证明三件事，全部在真实 DOM 上取，不靠注入变量：
 *   1. 音频工程打开、无 start_seconds → checkRebuild() 后侧栏出现弱提示且文案含「暂不可用」
 *   2. 提示元素真实可见（offsetHeight > 0），不是 display:none 的空壳
 *   3. 有可信结论（段数变化 → rebuilt）后提示必须消失
 * 任何一条不成立，说明这个字段仍然没人消费。
 */
'use strict';
import { spawn } from 'node:child_process';

const ROOT = 'www';
const SRV = 'tools/dev/staticsrv.cjs';
const PORT = 4246, CDP = 9302;

const srv = spawn(process.execPath, [SRV, ROOT, String(PORT)], { stdio: 'ignore' });
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const e = spawn(EDGE, [
    '--remote-debugging-port=' + CDP, '--headless=new', '--no-first-run', '--no-default-browser-check',
    '--user-data-dir=' + process.env.TEMP + '/edge_v76_hint',
    '--window-size=900,420',
    'http://127.0.0.1:' + PORT + '/index.html',
], { stdio: 'ignore' });

let ws, id = 0; const pend = new Map();
let pass = 0, fail = 0;
const check = (n, c, extra) => {
    if (c) { pass++; console.log('PASS ' + n + (extra ? ' | ' + extra : '')); }
    else { fail++; console.log('FAIL ' + n + (extra ? ' | ' + extra : '')); }
};

try {
    let list;
    for (let i = 0; i < 40; i++) {
        try {
            list = await (await fetch('http://127.0.0.1:' + CDP + '/json/list')).json();
            if (list.find(t => t.type === 'page' && t.url.includes(String(PORT)))) break;
        } catch { }
        await new Promise(r => setTimeout(r, 400));
    }
    const pg = list.find(t => t.type === 'page' && t.url.includes(String(PORT)));
    if (!pg) throw new Error('找不到页面');

    ws = new WebSocket(pg.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    ws.onmessage = ev => {
        const m = JSON.parse(ev.data);
        if (m.id && pend.has(m.id)) { pend.get(m.id)(m.result); pend.delete(m.id); }
    };
    const send = (me, pa = {}) => new Promise(res => {
        const mid = ++id; pend.set(mid, res);
        ws.send(JSON.stringify({ id: mid, method: me, params: pa }));
    });
    const q = async expr => (await send('Runtime.evaluate', {
        expression: expr, returnByValue: true, awaitPromise: true
    })).result?.value;

    await send('Runtime.enable');
    await new Promise(r => setTimeout(r, 2200));

    /* ---- 1. 音频工程 + 28 段真实命名（无 start_seconds） ---- */
    const setup = await q(`(async function(){
        try {
            var L = window.__avLogic, AV = window.__av;
            var proj = 'v76audio';
            L.saveMeta({ name: proj, mode: 'audio', fps: null, folderName: 'vocals' });
            L.saveMarks(proj, { version: 1, marks: [] });
            await AV.open(proj);
            for (var i = 0; i < 60; i++) {
                await new Promise(r => setTimeout(r, 100));
                if (document.querySelector('.av-top-title')) break;
            }
            /* 真实 28 段命名：segNNN_vocals.wav —— parseSeq 取末尾数字得 null，label 退化为 auto-N */
            var names = [];
            for (var k = 1; k <= 28; k++) names.push('seg' + String(k).padStart(3, '0') + '_vocals.wav');
            AV._S.files = L.buildFileList(names, 'audio');
            AV._S.marks = L.loadMarks(proj);
            AV._checkRebuild();               // 走真实 checkRebuild → setRebuildUnknown
            var h = AV.rebuildHint();
            return JSON.stringify({ n: AV._S.files.length, label0: AV._S.files[0].label,
                seq0: AV._S.files[0].seq, hint: h });
        } catch (err) { return 'ERR ' + (err && err.stack || err.message); }
    })()`);
    console.log('setup:', setup);
    const S1 = setup && setup.startsWith('{') ? JSON.parse(setup) : null;
    if (!S1) check('音频工程可打开', false, String(setup).slice(0, 300));
    else {
        check('文件列表 28 段', S1.n === 28, 'n=' + S1.n);
        check('label 退化为 auto-1', S1.label0 === 'auto-1', 'label=' + S1.label0);
        check('seq 为 null', S1.seq0 === null, 'seq=' + String(S1.seq0));
        check('rebuildUnknown=true', S1.hint.unknown === true, JSON.stringify(S1.hint));
        check('提示含「暂不可用」', /暂不可用/.test(S1.hint.text || ''), S1.hint.text);
    }

    /* ---- 2. 提示元素真实可见（不是在 DOM 里但 display:none） ---- */
    const vis = await q(`(function(){
        var el = document.querySelector('.av-side-hint');
        if (!el) return null;
        var r = el.getBoundingClientRect();
        return { h: Math.round(r.height), w: Math.round(r.width),
            disp: getComputedStyle(el).display, text: (el.textContent || '').slice(0, 80) };
    })()`);
    console.log('visible:', JSON.stringify(vis));
    check('侧栏提示元素存在', !!vis);
    check('提示真实占位可见', !!(vis && vis.disp !== 'none' && vis.h > 0), JSON.stringify(vis));

    /* ---- 3. 可信结论后提示消失：段数 28 → 20 不行，改成 20 → 28
     * 注意：音频段的起点秒只来自 marks.start_seconds，文件名给不出来。
     * 所以这里必须自己造 marks（seg = 真实 label），否则再改多少文件也还是 unknown。 ---- */
    const clear = await q(`(async function(){
        try {
            var L = window.__avLogic, AV = window.__av;
            function mkMarks(files, base) {
                return { version: 1, marks: files.map(function (f, i) {
                    return { seg: f.label, start_seconds: +(base + i * 3).toFixed(3) };
                }) };
            }
            var names20 = [];
            for (var k = 1; k <= 20; k++) names20.push('line' + String(k).padStart(3, '0') + '_a.wav');
            AV._S.files = L.buildFileList(names20, 'audio');
            AV._S.marks = mkMarks(AV._S.files, 0);
            delete AV._S.meta.segSig;
            AV._checkRebuild();               // first → 记指纹
            var hintAfterFirst = AV.rebuildHint();
            var names28 = [];
            for (var j = 1; j <= 28; j++) names28.push('line' + String(j).padStart(3, '0') + '_a.wav');
            AV._S.files = L.buildFileList(names28, 'audio');
            AV._S.marks = mkMarks(AV._S.files, 10);   // 段数 + 起点全变 → rebuilt
            window.confirm = function () { return false; };   // headless 下 confirm 会阻塞
            window.alert = function () { };
            AV._checkRebuild();               // rebuilt → 提示应清掉
            var hintAfterRebuilt = AV.rebuildHint();
            return JSON.stringify({ first: hintAfterFirst, rebuilt: hintAfterRebuilt,
                segSig: AV._S.meta.segSig });
        } catch (err) { return 'ERR ' + (err && err.stack || err.message); }
    })()`);
    console.log('clear:', clear);
    const C = clear && clear.startsWith('{') ? JSON.parse(clear) : null;
    if (!C) check('可信结论链路可执行', false, String(clear).slice(0, 300));
    else {
        check('首记时无 unknown 提示', C.first.unknown === false, JSON.stringify(C.first));
        check('rebuilt 后提示消失', C.rebuilt.unknown === false && C.rebuilt.visible === false,
            JSON.stringify(C.rebuilt));
    }

    const vis2 = await q(`(function(){
        var el = document.querySelector('.av-side-hint');
        if (!el) return null;
        return { disp: getComputedStyle(el).display, h: Math.round(el.getBoundingClientRect().height) };
    })()`);
    check('DOM 层面提示已隐藏', !!(vis2 && vis2.disp === 'none'), JSON.stringify(vis2));

} catch (ex) {
    console.log('ERR', ex && (ex.stack || ex.message));
    fail++;
} finally {
    try { ws && ws.close(); } catch { }
    try { srv.kill(); e.kill(); } catch { }
    console.log('v76-rebuild-hint-dom: ' + pass + '/' + (pass + fail) + (fail ? ' === FAIL ===' : ' === ALL PASS ==='));
    process.exit(fail ? 1 : 0);
}

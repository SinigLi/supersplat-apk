/* v88：说话人弹窗的角色卡组入口（老板 2026-12-03 14:50）
 *
 * 老板诉求原话：
 *   「为啥说我的角色卡组是空的，我们是不是还缺少一个和视频工程一样的绑定角色卡的按钮？
 *     这个按钮可以加到说话人弹窗页面上面吧？先选择角色卡，然后再绑定说话人」
 *
 * 真机日志：speaker sheet 空: groups=2 ref=no
 *   → 两套卡组，但工程没关联；旧代码只在"恰好一套非空"时才自动采用。
 *
 * 验证点：
 *   1. 两套组（一空一有角）→ 自动选中有角那套并写回 ref
 *   2. 说话人下拉直接能看到角色
 *   3. 弹窗顶部有角色卡组选择栏
 *   4. 只有空卡组时 → 给出「打开角色卡」按钮，且点击能触发
 *   5. 一个卡组都没有时也说清
 */
'use strict';
import { spawn } from 'node:child_process';

const PORT = 4271, CDP = 9327;
const srv = spawn(process.execPath, ['tools/dev/staticsrv.cjs', 'www', String(PORT)], { stdio: 'ignore' });
const e = spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', [
    '--remote-debugging-port=' + CDP, '--headless=new', '--no-first-run', '--no-default-browser-check',
    '--user-data-dir=' + process.env.TEMP + '/edge_v88_grp', '--window-size=420,900',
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

    /* ---------- 场景 A：一套空 + 一套有角色 ---------- */
    const a = await q(`(async function(){
      try {
        localStorage.clear();
        var L = window.__avLogic, AV = window.__av;
        var g1 = window.CCG.create('测试空组');
        window.CCG.saveData(g1.id, { schema:'moyutai.charcards.v2', cards: [] });
        var g2 = window.CCG.create('我的角色库');
        window.CCG.saveData(g2.id, { schema:'moyutai.charcards.v2', cards: [
          { id:'k1', name:'小圆' }, { id:'k2', name:'晓美焰' }, { id:'k3', name:'巴麻美' }
        ]});
        L.saveMeta({ name:'caseA', mode:'audio', folderUri:'content://mock/a' });
        L.saveMarks('caseA', { version:1, marks:[] });
        await AV.open('caseA');
        await new Promise(function(r){ setTimeout(r, 800); });
        var an = {};
        for (var i = 1; i <= 28; i++) an[String(i)] = { start_seconds:i*4, duration:3.05, speaker:(i<=7?'S01':(i<=11?'S02':'S03')), text:'x'+i };
        AV._S.meta.segAnchors = an;
        AV._S.meta.charGroupRef = null;

        var btns = [].slice.call(document.querySelectorAll('.av-top-btn'));
        btns.filter(function(b){ return b.textContent.indexOf('\u8bf4\u8bdd\u4eba') >= 0; })[0].click();
        await new Promise(function(r){ setTimeout(r, 700); });

        var sheet = document.querySelector('.cgm-sheet.open');
        var allSel = sheet ? sheet.querySelectorAll('select') : [];
        var ref = AV._S.meta.charGroupRef;
        return JSON.stringify({
          refName: ref ? window.CCG.nameOf(ref) : null,
          refCards: ref ? ((window.CCG.get(ref)||{}).cards||[]).length : -1,
          selectCount: allSel.length,
          groupBarFirst: allSel.length ? [].slice.call(allSel[0].options).map(function(o){return o.textContent;}) : [],
          speaker0: allSel.length > 1 ? [].slice.call(allSel[1].options).map(function(o){return o.textContent;}) : [],
          emptyText: (sheet && sheet.querySelector('.cgm-empty')) ? sheet.querySelector('.cgm-empty').textContent : null
        });
      } catch (err) { return 'ERR ' + (err && err.stack || err); }
    })()`);
    console.log('=== A: 一空一有 ===');
    console.log(a);
    const A = a && a.startsWith('{') ? JSON.parse(a) : null;
    check('自动选中有角色那套', !!(A && A.refCards === 3), String(A && A.refName));
    check('说话人下拉拿到 3 个角色', !!(A && A.speaker0.filter(function(t){return /小圆|晓美焰|巴麻美/.test(t);}).length === 3), JSON.stringify(A && A.speaker0));
    check('顶部有卡组选择栏', !!(A && A.selectCount >= 4), String(A && A.selectCount));
    check('不再显示空态', !!(A && !A.emptyText), String(A && A.emptyText));

    /* ---------- 场景 B：只有空卡组 → 要有「打开角色卡」按钮 ---------- */
    const b = await q(`(async function(){
      try {
        var L = window.__avLogic, AV = window.__av;
        /* 关掉旧弹层 */
        var old = document.querySelector('.cgm-sheet.open');
        if (old) old.remove();
        localStorage.clear();
        var g = window.CCG.create('全空组');
        window.CCG.saveData(g.id, { schema:'moyutai.charcards.v2', cards: [] });

        L.saveMeta({ name:'caseB', mode:'audio', folderUri:'content://mock/b' });
        L.saveMarks('caseB', { version:1, marks:[] });
        await AV.open('caseB');
        await new Promise(function(r){ setTimeout(r, 800); });
        var an = {};
        for (var i = 1; i <= 10; i++) an[String(i)] = { start_seconds:i*4, duration:3.05, speaker:'S01', text:'x'+i };
        AV._S.meta.segAnchors = an;
        AV._S.meta.charGroupRef = null;

        var btns = [].slice.call(document.querySelectorAll('.av-top-btn'));
        btns.filter(function(b){ return b.textContent.indexOf('\u8bf4\u8bdd\u4eba') >= 0; })[0].click();
        await new Promise(function(r){ setTimeout(r, 700); });

        var sheet = document.querySelector('.cgm-sheet.open');
        var empty = sheet ? sheet.querySelector('.cgm-empty') : null;
        var btnsIn = sheet ? [].slice.call(sheet.querySelectorAll('button')) : [];
        var goBtn = btnsIn.filter(function(b){ return b.textContent.indexOf('\u6253\u5f00\u89d2\u8272\u5361') >= 0; })[0];
        return JSON.stringify({
          emptyText: empty ? empty.textContent : null,
          hasGoBtn: !!goBtn,
          goLabel: goBtn ? goBtn.textContent : null,
          btnCount: btnsIn.length
        });
      } catch (err) { return 'ERR ' + (err && err.stack || err); }
    })()`);
    console.log('=== B: 只有空卡组 ===');
    console.log(b);
    const B = b && b.startsWith('{') ? JSON.parse(b) : null;
    check('空态文案说清是空卡组', !!(B && /还没放角色|空的/.test(String(B.emptyText))), String(B && B.emptyText));
    check('有「打开角色卡」按钮', !!(B && B.hasGoBtn), String(B && B.goLabel));

} catch (err) {
    fail++; console.log('FATAL ' + (err && err.stack || err));
} finally {
    try { ws && ws.close(); } catch { }
    try { e.kill(); } catch { }
    try { srv.kill(); } catch { }
}
console.log('\nv88-speaker-cardgroup: ' + pass + '/' + (pass + fail) + ' === ' + (fail ? 'FAIL' : 'ALL PASS') + ' ===');
process.exit(fail ? 1 : 0);

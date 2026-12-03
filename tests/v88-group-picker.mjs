/* v88：说话人弹层顶部的「选择角色卡组」（老板 2026-12-03 要求）
 *
 * 老板原话：「我们是不是还缺少一个和视频工程一样的绑定角色卡的按钮？
 *   这个按钮可以加到说话人弹窗页面上面吧？先选择角色卡，然后再绑定说话人」
 * 并追问：「为啥说我的角色卡组是空的」——因为他有 2 套卡组，
 * 我上一版只在「全局恰好一套非空」时才自动采用，两套就都落空。
 *
 * 验证点：
 *   1. 有 2 套（1 有卡 1 空）时，弹层不再说「空」
 *   2. 顶部有卡组下拉，列出全部卡组并带角色数
 *   3. 点「用这套」把 charGroupRef 写回工程
 *   4. 切换后说话人下拉里的角色跟着换
 */
'use strict';
import { spawn } from 'node:child_process';

const PORT = 4265, CDP = 9321;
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
        if (r?.exceptionDetails) return 'EXC ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text);
        return r.result?.value;
    };
    await send('Runtime.enable');
    await new Promise(r => setTimeout(r, 2400));

    const out = await q(`(async function(){
      try {
        var L = window.__avLogic, AV = window.__av;
        /* 两套卡组：A 有 3 个角色，B 是空的 */
        var A = window.CCG.create('A组有卡');
        window.CCG.saveData(A.id, { schema:'moyutai.charcards.v2', descGroups:[], cards:[
          {id:'a1',name:'小圆'},{id:'a2',name:'晓美焰'},{id:'a3',name:'巴麻美'}] });
        var B = window.CCG.create('B组空的');

        /* 工程不关联任何卡组 */
        L.saveMeta({ name:'grp', mode:'audio', folderUri:'content://mock/g' });
        L.saveMarks('grp', { version:1, marks:[] });
        await AV.open('grp');
        await new Promise(function(r){ setTimeout(r, 800); });
        var anchors = {};
        for (var i = 1; i <= 28; i++) anchors[String(i)] = { start_seconds: i*4, duration: 3.05, speaker: (i<=7?'S01':(i<=11?'S02':'S03')), text:'x'+i };
        AV._S.meta.segAnchors = anchors;
        AV._S.meta.charGroupRef = null;

        var btns = [].slice.call(document.querySelectorAll('.av-top-btn'));
        var spk = btns.filter(function(b){ return b.textContent.indexOf('\u8bf4\u8bdd\u4eba') >= 0; })[0];
        if (!spk) return JSON.stringify({ err:'no speaker btn' });
        spk.click();
        await new Promise(function(r){ setTimeout(r, 600); });

        var sheet = document.querySelector('.cgm-sheet.open');
        if (!sheet) return JSON.stringify({ err:'no sheet' });
        var body = sheet.querySelector('#avsBody');

        /* 顶部卡组下拉：应该是第一个 select */
        var grpSel = body.querySelector('select');
        var grpOpts = grpSel ? [].slice.call(grpSel.querySelectorAll('option')).map(function(o){ return o.textContent; }) : [];

        /* 说话人下拉：avsRows 里的 select */
        var rowsBox = body.querySelector('#avsRows');
        var spkSels = rowsBox ? rowsBox.querySelectorAll('select') : [];

        return JSON.stringify({
          saysEmpty: /\u4f60\u6709 2 \u5957\u5361\u7ec4\uff0c\u4f46\u90fd\u662f\u7a7a\u7684/.test(body.textContent),
          grpOptionCount: grpOpts.length,
          grpOptions: grpOpts,
          spkSelectCount: spkSels.length,
          spkOptionsFirst: spkSels.length ? [].slice.call(spkSels[0].querySelectorAll('option')).map(function(o){return o.textContent;}) : [],
          refBefore: AV._S.meta.charGroupRef || null,
          groupIds: { A: A.id, B: B.id }
        });
      } catch (err) { return 'ERR ' + (err && err.stack || err); }
    })()`);
    console.log('=== 两套卡组 ===');
    console.log(out);
    const R = out && out.startsWith('{') ? JSON.parse(out) : null;

    check('不再谎称「都是空的」', !!(R && R.saysEmpty === false), String(R && R.saysEmpty));
    check('顶部卡组下拉列出 2 套', !!(R && R.grpOptionCount === 2), String(R && R.grpOptionCount));
    check('下拉显示每组角色数', !!(R && R.grpOptions.some(function(o){ return /3 \u4e2a\u89d2\u8272/.test(o); }) && R.grpOptions.some(function(o){ return /0 \u4e2a\u89d2\u8272/.test(o); })),
        JSON.stringify(R && R.grpOptions));
    check('说话人下拉可选（用的是有卡那套）', !!(R && R.spkSelectCount === 3), String(R && R.spkSelectCount));
    check('说话人下拉含角色名', !!(R && R.spkOptionsFirst.some(function(o){ return /小圆/.test(o); })), JSON.stringify(R && R.spkOptionsFirst));

    /* ---- 点「用这套」切到空的 B 组，说话人应有提示 ---- */
    const out2 = await q(`(async function(){
      try {
        var sheet = document.querySelector('.cgm-sheet.open');
        var body = sheet.querySelector('#avsBody');
        var grpSel = body.querySelector('select');
        var A = window.__av._S.meta;
        /* 选空组 B */
        var optB = [].slice.call(grpSel.querySelectorAll('option')).filter(function(o){ return /B\u7ec4\u7a7a\u7684/.test(o.textContent); })[0];
        if (!optB) return JSON.stringify({ err:'no B option' });
        grpSel.value = optB.value;
        var useBtn = [].slice.call(body.querySelectorAll('button')).filter(function(b){ return /用这套/.test(b.textContent); })[0];
        if (!useBtn) return JSON.stringify({ err:'no use button' });
        useBtn.click();
        await new Promise(function(r){ setTimeout(r, 700); });

        var body2 = document.querySelector('.cgm-sheet.open #avsBody');
        var rowsBox = body2.querySelector('#avsRows');
        return JSON.stringify({
          refAfter: window.__av._S.meta.charGroupRef || null,
          sheetText: body2.textContent.slice(0, 160),
          spkSelectCount: rowsBox ? rowsBox.querySelectorAll('select').length : 0,
          saysGroupsEmpty: body2.textContent.indexOf('里面还没放角色') >= 0
        });
      } catch (err) { return 'ERR ' + (err && err.stack || err); }
    })()`);
    console.log('=== 切到空组 ===');
    console.log(out2);
    const R2 = out2 && out2.startsWith('{') ? JSON.parse(out2) : null;

    check('切组后 charGroupRef 已更新', !!(R2 && R2.refAfter), String(R2 && R2.refAfter));
    check('切到空组后提示「都是空的」', !!(R2 && R2.saysGroupsEmpty), String(R2 && R2.saysGroupsEmpty));
    check('切到空组后没有可选的说话人角色', !!(R2 && R2.spkSelectCount === 0), String(R2 && R2.spkSelectCount));

} catch (err) {
    fail++; console.log('FATAL ' + (err && err.stack || err));
} finally {
    try { ws && ws.close(); } catch { }
    try { e.kill(); } catch { }
    try { srv.kill(); } catch { }
}
console.log('\nv88-group-picker: ' + pass + '/' + (pass + fail) + ' === ' + (fail ? 'FAIL' : 'ALL PASS') + ' ===');
process.exit(fail ? 1 : 0);

/* 验证：工程没关联卡组，但全局只有一套非空卡组 → 自动关联并用它 */
'use strict';
import { spawn } from 'node:child_process';

const PORT = 4259, CDP = 9315;
const srv = spawn(process.execPath, ['tools/dev/staticsrv.cjs', 'www', String(PORT)], { stdio: 'ignore' });
const e = spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', [
    '--remote-debugging-port=' + CDP, '--headless=new', '--no-first-run', '--no-default-browser-check',
    '--user-data-dir=' + process.env.TEMP + '/edge_autolink', '--window-size=420,900',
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

    const out = await q(`(async function(){
      try {
        var L = window.__avLogic, AV = window.__av;
        /* 建一套有 3 个角色的全局卡组（用正确 schema） */
        /* 先清干净：user-data-dir 持久化，重跑会撞上「同名卡组已存在」——
         * CCG.create 对重名直接返 null，测试会在自己的准备段就崩。 */
        try { localStorage.removeItem('moyutai-cardgroups-v1'); } catch (eC) { }
        var g = window.CCG.create('我的角色库');
        var ok = window.CCG.saveData(g.id, { schema:'moyutai.charcards.v2', cards: [
          { id:'c1', name:'小圆' }, { id:'c2', name:'晓美焰' }, { id:'c3', name:'巴麻美' }
        ]});
        var gs = window.CCG.list().map(function(x){ return x.name + ':' + ((x.data&&x.data.cards)||[]).length; });

        /* 工程不关联 */
        L.saveMeta({ name:'autolink', mode:'audio', folderUri:'content://mock/z' });
        L.saveMarks('autolink', { version:1, marks:[] });
        await AV.open('autolink');
        await new Promise(function(r){ setTimeout(r, 700); });
        var anchors = {};
        for (var i = 1; i <= 28; i++) anchors[String(i)] = { start_seconds: i*4, duration: 3.05, speaker: (i<=7?'S01':(i<=11?'S02':'S03')), text:'x'+i };
        AV._S.meta.segAnchors = anchors;
        AV._S.meta.charGroupRef = null;
        var refBefore = AV._S.meta.charGroupRef;

        /* 开弹层 */
        var btns = [].slice.call(document.querySelectorAll('.av-top-btn'));
        var spk = btns.filter(function(b){ return b.textContent.indexOf('\u8bf4\u8bdd\u4eba') >= 0; })[0];
        spk.click();
        await new Promise(function(r){ setTimeout(r, 500); });
        var sheet = document.querySelector('.cgm-sheet.open');
        var body = sheet && sheet.querySelector('#avsBody');
        /* 2026-12-03：弹层顶部新增了「角色卡组」选择框，
         * 按 select 总数会把卡组框也算成说话人。只统计 #avsRows 里的。 */
        var rowsBox = body && body.querySelector('#avsRows');
        var sels = rowsBox ? rowsBox.querySelectorAll('select') : [];
        var opts = [];
        if (sels.length) {
          var o0 = sels[0].querySelectorAll('option');
          for (var k = 0; k < o0.length; k++) opts.push(o0[k].textContent);
        }
        return JSON.stringify({
          saved: ok,
          groups: gs,
          refBefore: refBefore,
          refAfter: AV._S.meta.charGroupRef || null,
          selectCount: sels.length,
          options: opts,
          saysNoCards: body ? /\u8fd8\u6ca1\u6709\u89d2\u8272\u5361/.test(body.textContent) : null
        });
      } catch (err) { return 'ERR ' + (err && err.stack || err); }
    })()`);
    console.log('=== 自动关联 ===');
    console.log(out);
    const R = out && out.startsWith('{') ? JSON.parse(out) : null;

    check('卡组保存成功且有 3 个角色', !!(R && R.saved && /:3$/.test(String(R.groups && R.groups[0]))), JSON.stringify(R && R.groups));
    check('打开前工程未关联', !!(R && !R.refBefore));
    check('打开弹层后自动关联了卡组', !!(R && R.refAfter), String(R && R.refAfter));
    check('弹层出现 3 个说话人下拉', !!(R && R.selectCount === 3), String(R && R.selectCount));
    check('下拉里能看到角色名', !!(R && R.options.some(function(o){ return o.indexOf('小圆') >= 0; })), JSON.stringify(R && R.options));
    check('不再说「还没有角色卡」', !!(R && R.saysNoCards === false), String(R && R.saysNoCards));

} catch (err) {
    fail++; console.log('FATAL ' + (err && err.stack || err));
} finally {
    try { ws && ws.close(); } catch { }
    try { e.kill(); } catch { }
    try { srv.kill(); } catch { }
}
console.log('\nv86-cardgroup-autolink: ' + pass + '/' + (pass + fail) + ' === ' + (fail ? 'FAIL' : 'ALL PASS') + ' ===');
process.exit(fail ? 1 : 0);

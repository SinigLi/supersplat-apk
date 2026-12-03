/* 复现老板 14:48 现场：groups=2、ref=no，弹层说「都是空的」
 * 怀疑：两套卡组里至少一套有角色，但 resolveCardGroup 只在
 * 「恰好一套非空」时才自动关联，多于一套就返回 null → 回退空 → 文案乱说。
 */
'use strict';
import { spawn } from 'node:child_process';

const PORT = 4265, CDP = 9321;
const srv = spawn(process.execPath, ['tools/dev/staticsrv.cjs', 'www', String(PORT)], { stdio: 'ignore' });
const e = spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', [
    '--remote-debugging-port=' + CDP, '--headless=new', '--no-first-run', '--no-default-browser-check',
    '--user-data-dir=' + process.env.TEMP + '/edge_two_groups', '--window-size=420,900',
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
        /* 先清干净：user-data-dir 会持久化，上一次跑完的卡组还在，
         * 同名 create 会直接返 null，测试自己先崩。 */
        try { localStorage.removeItem('moyutai-cardgroups-v1'); } catch (eC) { }
        /* 两套卡组，两套都有角色（老板现场 groups=2） */
        var g1 = window.CCG.create('\\u9b54\\u6cd5\\u5c11\\u5973\\u5c0f\\u5706');
        if (!g1) return 'CREATE_NULL_1';
        window.CCG.saveData(g1.id, { schema:'moyutai.charcards.v2', cards: [
          { id:'a1', name:'\\u5c0f\\u5706' }, { id:'a2', name:'\\u6653\\u7f8e\\u7130' }
        ]});
        var g2 = window.CCG.create('\\u5907\\u7528\\u7ec4');
        if (!g2) return 'CREATE_NULL_2';
        window.CCG.saveData(g2.id, { schema:'moyutai.charcards.v2', cards: [
          { id:'b1', name:'\\u5df4\\u9ebb\\u7f8e' }
        ]});

        var L = window.__avLogic, AV = window.__av;
        L.saveMeta({ name:'twoGroups', mode:'audio', folderUri:'content://mock/t' });
        L.saveMarks('twoGroups', { version:1, marks:[] });
        await AV.open('twoGroups');
        await new Promise(function(r){ setTimeout(r, 800); });
        var anchors = {};
        for (var i = 1; i <= 4; i++) anchors[String(i)] = { start_seconds: i*4, duration: 3, speaker: 'S0'+i, text:'x'+i };
        AV._S.meta.segAnchors = anchors;
        AV._S.meta.charGroupRef = null;

        var btns = [].slice.call(document.querySelectorAll('.av-top-btn'));
        var spk = btns.filter(function(b){ return b.textContent.indexOf('\u8bf4\u8bdd\u4eba') >= 0; })[0];
        if (!spk) return JSON.stringify({ err:'no btn' });
        spk.click();
        await new Promise(function(r){ setTimeout(r, 600); });

        var sheet = document.querySelector('.cgm-sheet.open');
        var body = sheet && sheet.querySelector('#avsBody');
        var sels = body ? body.querySelectorAll('select') : [];
        var groupSelect = body ? body.querySelector('select') : null;
        var opts = [];
        if (groupSelect) for (var k = 0; k < groupSelect.options.length; k++) opts.push(groupSelect.options[k].textContent);
        var speakerSelects = 0;
        if (sels.length) {
          for (var s2 = 0; s2 < sels.length; s2++) if (sels[s2] !== groupSelect) speakerSelects++;
        }
        return JSON.stringify({
          ref: AV._S.meta.charGroupRef || null,
          sheetText: body ? body.textContent.slice(0, 200) : null,
          groupOptions: opts,
          groupSelectCount: groupSelect ? groupSelect.options.length : 0,
          speakerSelects: speakerSelects,
          saysEmpty: body ? /\\u90fd\\u662f\\u7a7a\\u7684/.test(body.textContent) : null
        });
      } catch (err) { return 'ERR ' + (err && err.stack || err); }
    })()`);
    console.log('=== 两套都有内容、工程未关联 ===');
    console.log(out);
    const R = out && out.startsWith('{') ? JSON.parse(out) : null;

    check('自动关联到其中一套', !!(R && R.ref), String(R && R.ref && R.ref.slice(0, 8)));
    check('不再谎称「都是空的」', !!(R && R.saysEmpty === false), String(R && R.saysEmpty));
    check('每个说话人都有下拉可选', !!(R && R.speakerSelects === 4), String(R && R.speakerSelects));
    check('卡组下拉列出两套并显示角色数', !!(R && R.groupOptions.length === 2 && R.groupOptions.every(function(o){ return o.indexOf('个角色') >= 0; })), JSON.stringify(R && R.groupOptions));

} catch (err) {
    fail++; console.log('FATAL ' + (err && err.stack || err));
} finally {
    try { ws && ws.close(); } catch { }
    try { e.kill(); } catch { }
    try { srv.kill(); } catch { }
}
console.log('\nv88-two-groups: ' + pass + '/' + (pass + fail) + ' === ' + (fail ? 'FAIL' : 'ALL PASS') + ' ===');
process.exit(fail ? 1 : 0);

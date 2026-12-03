/* v79 DOM 探针：阶段 2 说话人自动绑定（F-10）
 *
 * 单测证明的是数据层对；这里证明「点进去能用、点应用真的改了界面上看得见的东西」。
 * 阶段 1 的教训：函数对 ≠ 接线对。所以全部走真实 DOM 点击。
 */
'use strict';
import { spawn } from 'node:child_process';

const ROOT = 'www';
const SRV = 'tools/dev/staticsrv.cjs';
const PORT = 4249, CDP = 9305;

const srv = spawn(process.execPath, [SRV, ROOT, String(PORT)], { stdio: 'ignore' });
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const e = spawn(EDGE, [
    '--remote-debugging-port=' + CDP, '--headless=new', '--no-first-run', '--no-default-browser-check',
    '--user-data-dir=' + process.env.TEMP + '/edge_v79_speaker',
    '--window-size=900,520',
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
    const q = async expr => {
        const r = await send('Runtime.evaluate', {
            expression: expr, returnByValue: true, awaitPromise: true
        });
        if (r && r.exceptionDetails) {
            const d = r.exceptionDetails;
            console.log('  [eval exception] ' + (d.exception && (d.exception.description || d.exception.value) || d.text));
        }
        return r.result?.value;
    };

    await send('Runtime.enable');
    await new Promise(r => setTimeout(r, 2200));

    /* ---- 准备：音频工程 + 3 个说话人 + 一张角色卡 ---- */
    const setup = await q(`(async function(){
        try {
            var L = window.__avLogic, AV = window.__av;
            var proj = 'v79spk';
            var names = ['seg001_vocals.wav','seg002_vocals.wav','seg003_vocals.wav','seg004_vocals.wav'];
            var spk = ['spk1','spk1','spk2',''];
            var lines = ['段号,起点秒,时长秒,人声片段,说话人,台词'];
            for (var j = 0; j < names.length; j++) {
                lines.push([String(j+1).padStart(3,'0'), (j*4).toFixed(3), '4.000',
                    'audio/vocals/' + names[j], spk[j], '台词' + (j+1)].join(','));
            }
            L.saveMeta({ name: proj, mode: 'audio', folderName: 'vocals' });
            L.saveMarks(proj, { version: 1, marks: [] });
            await AV.open(proj);
            for (var i = 0; i < 60; i++) { await new Promise(r => setTimeout(r, 100)); if (document.querySelector('.av-top-title')) break; }
            AV._S.files = L.buildFileList(names, 'audio');
            var r = L.anchorsFromCsv(lines.join('\\n'), AV._S.files);
            AV._S.meta.segAnchors = r.anchors;
            /* 一张本工程角色卡 */
            L.saveChars(proj, { schema:'moyutai.charcards.v1', cards: [{ id:'card-A', name:'阿明', global_desc:'男，30岁', prompt_extend:'p' }] });
            return JSON.stringify({ n: AV._S.files.length, anchors: Object.keys(r.anchors).length, ok: r.ok });
        } catch (err) { return 'ERR ' + (err && err.stack || err.message); }
    })()`);
    console.log('setup:', setup);
    const S0 = setup && setup.startsWith('{') ? JSON.parse(setup) : null;
    check('音频工程就绪', !!(S0 && S0.n === 4), String(setup).slice(0, 200));
    check('清单锚点 4 段', !!(S0 && S0.ok && S0.anchors === 4), JSON.stringify(S0));

    /* ---- 1. 顶栏「说话人」按钮存在且可点 ---- */
    const btnInfo = await q(`(function(){
        var btns = [].slice.call(document.querySelectorAll('.av-top-btn'));
        var hit = btns.filter(function(b){ return /说话人/.test(b.textContent); });
        return JSON.stringify({ total: btns.length, hit: hit.length, labels: btns.map(function(b){return b.textContent.trim();}) });
    })()`);
    console.log('buttons:', btnInfo);
    const BI = JSON.parse(btnInfo);
    check('音频工程顶栏出现「说话人」按钮', BI.hit === 1, JSON.stringify(BI.labels));

    /* ---- 2. 点开弹层，列出 2 个说话人 ---- */
    const sheet = await q(`(async function(){
        var btns = [].slice.call(document.querySelectorAll('.av-top-btn'));
        var hit = btns.filter(function(b){ return /说话人/.test(b.textContent); })[0];
        if (!hit) return 'NOBTN';
        var AV = window.__av, L = window.__avLogic;
        var diag = {
            hasFn: false, anchors: 0, mode: AV._S && AV._S.meta && AV._S.meta.mode,
            project: AV._S && AV._S.project
        };
        /* 直接调一次，绕过点击，先分清是「事件没挂」还是「函数里提前 return」 */
        try {
            var before = document.body.children.length;
            hit.click();
            await new Promise(function(r){ setTimeout(r, 400); });
            diag.bodyGrew = document.body.children.length - before;
            diag.sheets = document.querySelectorAll('.cgm-sheet').length;
            diag.anyMask = document.querySelectorAll('.cgm-mask').length;
            diag.lastChild = (document.body.lastElementChild && document.body.lastElementChild.className) || '';
        } catch (e) { diag.clickErr = String(e && e.message || e); }
        diag.sheetInDom = !!document.querySelector('.cgm-sheet.open');
        diag.anchors = Object.keys((AV._S && AV._S.meta && AV._S.meta.segAnchors) || {}).length;
        if (!diag.sheetInDom) {
            try {
                window.__av.openSpeakerSheetForTest = null;
            } catch (e2) {}
        }
        var card = document.querySelector('.cgm-sheet.open .cgm-card');
        if (!card) return JSON.stringify(diag);
        var rows = [].slice.call(card.querySelectorAll('.cgm-body > div > div')).filter(function(d){
            return d.querySelector('select');
        });
        var names = rows.map(function(r){ return r.querySelector('div').textContent; });
        var opts = rows.length ? rows[0].querySelectorAll('select option').length : 0;
        diag.rows = rows.length; diag.names = names; diag.opts = opts;
        return JSON.stringify(diag);
    })()`);
    console.log('sheet:', sheet);
    const SH = sheet && sheet.startsWith('{') ? JSON.parse(sheet) : null;
    check('弹层打开且列出 2 个说话人', !!(SH && SH.rows === 2), String(sheet));
    check('空说话人（第 4 段）没进列表', !!(SH && SH.names.join(',').indexOf('spk1') >= 0 && SH.names.join(',').indexOf('spk2') >= 0), JSON.stringify(SH && SH.names));
    check('下拉含「未绑定」+1 张角色卡', !!(SH && SH.opts === 2), String(SH && SH.opts));

    /* ---- 3. 选角色 → 应用（confirm 自动确认）→ 数据真的变了 ---- */
    const applied = await q(`(async function(){
        var out = {};
        var origConfirm = window.confirm;
        window.confirm = function(m){ out.prompt = m; return true; };
        var rows = [].slice.call(document.querySelectorAll('.cgm-sheet.open .cgm-card .cgm-body > div > div')).filter(function(d){ return d.querySelector('select'); });
        var row = rows.filter(function(r){ return /spk1/.test(r.textContent); })[0];
        if (!row) { window.confirm = origConfirm; return 'NOROW'; }
        var sel = row.querySelector('select');
        sel.value = 'card-A';
        var bs = [].slice.call(row.querySelectorAll('button'));
        var apply = bs.filter(function(b){ return /应用/.test(b.textContent); })[0];
        apply.click();
        await new Promise(function(r){ setTimeout(r, 400); });
        window.confirm = origConfirm;
        var L = window.__avLogic, AV = window.__av;
        var m1 = L.segCharRef(AV._S.marks, 'auto-1');
        var m2 = L.segCharRef(AV._S.marks, 'auto-2');
        var m3 = L.segCharRef(AV._S.marks, 'auto-3');
        return JSON.stringify({
            prompt: out.prompt || '',
            m1: m1 ? m1.chars[0].cardId : null,
            m2: m2 ? m2.chars[0].cardId : null,
            m3: m3 ? m3.chars[0].cardId : null,
            map: L.loadSpeakerMap(AV._S.project).spk1 || null,
            sheetStillOpen: !!document.querySelector('.cgm-sheet.open')
        });
    })()`);
    console.log('applied:', applied);
    const AP = applied && applied.startsWith('{') ? JSON.parse(applied) : null;
    check('应用前弹了确认框', !!(AP && /spk1/.test(AP.prompt) && /2 段/.test(AP.prompt)), String(AP && AP.prompt).slice(0, 90));
    check('spk1 的两段都挂上 card-A', !!(AP && AP.m1 === 'card-A' && AP.m2 === 'card-A'), JSON.stringify(AP && [AP.m1, AP.m2]));
    check('spk2 的段没被动', !!(AP && AP.m3 === null), String(AP && AP.m3));
    check('映射持久化了', !!(AP && AP.map && AP.map.cardId === 'card-A'), JSON.stringify(AP && AP.map));
    check('应用后弹层自动关闭', !!(AP && AP.sheetStillOpen === false));

    /* ---- 4. 列表角标反映出标注（界面上看得见） ---- */
    const badge = await q(`(function(){
        var L = window.__avLogic, AV = window.__av;
        AV._S.marks.marks.length;
        var cards = [].slice.call(document.querySelectorAll('.av-item'));
        var withBadge = cards.filter(function(c){ return c.querySelector('.av-b-char'); }).length;
        return JSON.stringify({ cards: cards.length, withBadge: withBadge });
    })()`);
    console.log('badge:', badge);
    const BG = JSON.parse(badge);
    check('列表出现角色角标', BG.withBadge >= 2, JSON.stringify(BG));

    /* ---- 5. 还原：只删自己绑的 ---- */
    const restored = await q(`(async function(){
        var btns = [].slice.call(document.querySelectorAll('.av-top-btn'));
        var hit = btns.filter(function(b){ return /说话人/.test(b.textContent); })[0];
        hit.click();
        await new Promise(function(r){ setTimeout(r, 350); });
        var rows = [].slice.call(document.querySelectorAll('.cgm-sheet.open .cgm-card .cgm-body > div > div')).filter(function(d){ return d.querySelector('select'); });
        var row = rows.filter(function(r){ return /spk1/.test(r.textContent); })[0];
        if (!row) return 'NOROW';
        var bs = [].slice.call(row.querySelectorAll('button'));
        var rb = bs.filter(function(b){ return /还原/.test(b.textContent); })[0];
        rb.click();
        await new Promise(function(r){ setTimeout(r, 400); });
        var L = window.__avLogic, AV = window.__av;
        return JSON.stringify({
            m1: L.segCharRef(AV._S.marks, 'auto-1'),
            m2: L.segCharRef(AV._S.marks, 'auto-2'),
            map: L.loadSpeakerMap(AV._S.project).spk1 || null
        });
    })()`);
    console.log('restored:', restored);
    const RS = restored && restored.startsWith('{') ? JSON.parse(restored) : null;
    check('还原后两段标签都清了', !!(RS && RS.m1 === null && RS.m2 === null), JSON.stringify(RS && [RS.m1, RS.m2]));
    check('还原后映射也清掉', !!(RS && RS.map === null));

    /* ---- 7. QA 2026-12-03 P1 回归：spkmap 丢失（PC 侧重映射后重载）后
     *        界面必须仍看得见“已绑”，且还原按钮仍能工作。
     *
     * 这是 QA 在真实主流程上测出来的：marks 里绑着卡，但 spkmap 是 App 本地键、
     * 不随打标包走。旧版以 map 为准 → 弹层说未绑、还原是死的。---- */
    const afterReload = await q(`(async function(){
      try {
        var L = window.__avLogic, AV = window.__av;
        var proj = AV._S.project;
        /* 造真实状态：两段绑 card-A */
        L.saveSpeakerMap(proj, { spk1: { cardId:'card-A', name:'阿明' } });
        var anchors = AV._S.meta.segAnchors || {};
        L.applySpeaker(AV._S.marks, anchors, ['auto-1','auto-2'], { cardId:'card-A', name:'阿明' });
        L.saveMarks(proj, AV._S.marks);
        /* 模拟：PC 侧重映射后重载——spkmap 被清光，marks 留着 */
        L.saveSpeakerMap(proj, {});
        await AV.open(proj);
        await new Promise(function(r){ setTimeout(r, 600); });
        AV._S.meta.segAnchors = anchors;
        /* 开弹层看界面 */
        var btns = [].slice.call(document.querySelectorAll('.av-top-btn'));
        var hit = btns.filter(function(b){ return /说话人/.test(b.textContent); })[0];
        hit.click();
        await new Promise(function(r){ setTimeout(r, 400); });
        var rows = [].slice.call(document.querySelectorAll('.cgm-sheet.open .cgm-card .cgm-body > div > div')).filter(function(d){ return d.querySelector('select'); });
        var row = rows.filter(function(r){ return /spk1/.test(r.textContent); })[0];
        var txt = row ? row.textContent : '';
        var BOUND_HDR = '\\u5f53\\u524d\\u5df2\\u7ed1';
        var CNT_PAT = '\\u6bb5';
        /* 点还原，看能不能真的拉到 */
        var restored = null;
        if (row) {
            var rb = [].slice.call(row.querySelectorAll('button')).filter(function(b){ return /还原/.test(b.textContent); })[0];
            rb.click();
            await new Promise(function(r){ setTimeout(r, 400); });
            restored = { m1: L.segCharRef(AV._S.marks,'auto-1'), m2: L.segCharRef(AV._S.marks,'auto-2') };
        }
        return JSON.stringify({
            rowFound: !!row, txt: txt,
            sawBound: txt.indexOf('\\u5f53\\u524d\\u5df2\\u7ed1') >= 0,
            sawCount: txt.indexOf('2/2') >= 0 && txt.indexOf('\\u6bb5') >= 0,
            restored: restored
        });
      } catch (e) { return 'ERR ' + (e && e.stack || e); }
    })()`);
    console.log('afterReload:', afterReload);
    const AR = afterReload && afterReload.startsWith('{') ? JSON.parse(afterReload) : null;
    check('map 丢失后仍显示“当前已绑”（以 marks 为准）', !!(AR && AR.sawBound), String(afterReload).slice(0, 200));
    check('“已绑 N/M 段”计数正确', !!(AR && AR.sawCount), String(AR && AR.txt).slice(0, 120));    check('map 丢失后还原仍能拉起', !!(AR && AR.restored && AR.restored.m1 === null && AR.restored.m2 === null),
        JSON.stringify(AR && AR.restored && [AR.restored.m1, AR.restored.m2]));

    /* ---- 8. QA 2026-12-03 P2：apply 压掉多角色段时，确认框必须报出数量 ---- */
    const multiWarn = await q(`(async function(){
        var L = window.__avLogic, AV = window.__av;
        var proj = AV._S.project;
        /* 造一个多角色段：auto-1 挂 card-A + card-X */
        L.upsertSegCharRef(AV._S.marks, 'auto-1', [{cardId:'card-A',name:'阿明'},{cardId:'card-X',name:'路人'}], null);
        L.saveMarks(proj, AV._S.marks);
        var anchors = AV._S.meta.segAnchors || {};
        L.applySpeaker(AV._S.marks, anchors, ['auto-2'], { cardId:'card-A', name:'阿明' });
        var orig = window.confirm, seen = '';
        window.confirm = function(m){ seen = m; return false; };
        var btns = [].slice.call(document.querySelectorAll('.av-top-btn'));
        var hit = btns.filter(function(b){ return /说话人/.test(b.textContent); })[0];
        hit.click();
        await new Promise(function(r){ setTimeout(r, 400); });
        var rows = [].slice.call(document.querySelectorAll('.cgm-sheet.open .cgm-card .cgm-body > div > div')).filter(function(d){ return d.querySelector('select'); });
        var row = rows.filter(function(r){ return /spk1/.test(r.textContent); })[0];
        if (!row) { window.confirm = orig; return 'NOROW'; }
        var sel = row.querySelector('select'); sel.value = 'card-A';
        var ab = [].slice.call(row.querySelectorAll('button')).filter(function(b){ return /应用/.test(b.textContent); })[0];
        ab.click();
        await new Promise(function(r){ setTimeout(r, 300); });
        window.confirm = orig;
        /* 关闭弹层 */
        var x = document.querySelector('.cgm-sheet.open .cgm-x'); if (x) x.click();
        return JSON.stringify({ msg: seen, warned: seen.indexOf('\\u591a\\u89d2\\u8272') >= 0, countReported: seen.indexOf('1 \\u6bb5') >= 0 });
    })()`);
    console.log('multiWarn:', multiWarn);
    const MW = multiWarn && multiWarn.startsWith('{') ? JSON.parse(multiWarn) : null;
    check('多角色段被覆盖时确认框说出后果', !!(MW && MW.warned), String(MW && MW.msg).slice(0, 160));
    check('确认框报出具体段数', !!(MW && MW.countReported), String(MW && MW.msg).slice(0, 160));

    /* ---- 6. 视频工程不该出现这个按钮（F-17 零回归） ---- */
    const videoBtn = await q(`(async function(){
        try {
            var L = window.__avLogic, AV = window.__av;
            L.saveMeta({ name:'v79vid', mode:'video', fps:25, folderName:'clips' });
            L.saveMarks('v79vid', { version:1, marks:[] });
            await AV.open('v79vid');
            await new Promise(function(r){ setTimeout(r, 500); });
            var btns = [].slice.call(document.querySelectorAll('.av-top-btn'));
            return JSON.stringify({ hit: btns.filter(function(b){ return /说话人/.test(b.textContent); }).length });
        } catch (err) { return 'ERR ' + (err && err.message || err); }
    })()`);
    console.log('video:', videoBtn);
    const VB = videoBtn && videoBtn.startsWith('{') ? JSON.parse(videoBtn) : null;
    check('视频工程没有说话人按钮', !!(VB && VB.hit === 0), String(videoBtn));

} catch (err) {
    fail++; console.log('FATAL ' + (err && err.stack || err));
} finally {
    try { ws && ws.close(); } catch { }
    try { e.kill(); } catch { }
    try { srv.kill(); } catch { }
}

console.log('\nv79-speaker-dom: ' + pass + '/' + (pass + fail) + ' === ' + (fail ? 'FAIL' : 'ALL PASS') + ' ===');
process.exit(fail ? 1 : 0);

/* v97 DOM 探针：merge 段可打标（头部禁选）、区间级文本/语言跟随切换 */
'use strict';
import { spawn } from 'node:child_process';

const ROOT = 'www';
const SRV = 'tools/dev/staticsrv.cjs';
const PORT = 4319, CDP = 9353;

const srv = spawn(process.execPath, [SRV, ROOT, String(PORT)], { stdio: 'ignore' });
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const e = spawn(EDGE, [
    '--remote-debugging-port=' + CDP, '--headless=new', '--no-first-run', '--no-default-browser-check',
    '--user-data-dir=' + process.env.TEMP + '/edge_v97_merge_range',
    '--window-size=900,560',
    'http://127.0.0.1:' + PORT + '/index.html',
], { stdio: 'ignore' });

let ws, id = 0; const pend = new Map();
let pass = 0, fail = 0;
const check = (n, c, extra) => {
    if (c) { pass++; console.log('PASS ' + n + (extra ? ' | ' + String(extra).slice(0, 170) : '')); }
    else { fail++; console.log('FAIL ' + n + (extra ? ' | ' + String(extra).slice(0, 220) : '')); }
};
const cleanup = () => { try { e.kill(); } catch { } try { srv.kill(); } catch { } };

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
        const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
        if (r && r.exceptionDetails) {
            const d = r.exceptionDetails;
            console.log('  [exc] ' + (d.exception && (d.exception.description || d.exception.value) || d.text).slice(0, 280));
        }
        return r.result?.value;
    };

    await send('Runtime.enable');
    await new Promise(r => setTimeout(r, 2400));

    const setup = await q(`(async function(){
        try {
            var L = window.__avLogic, AV = window.__av;
            var proj = 'v97merge';
            var names = ['seg001_vocals.wav','seg002_vocals.wav','seg003_vocals.wav'];
            var lines = ['段号,起点秒,时长秒,人声片段,说话人,台词',
                         '001,0.000,4.000,audio/vocals/seg001_vocals.wav,spk1,台词一',
                         '002,4.000,4.000,audio/vocals/seg002_vocals.wav,spk1,台词二',
                         '003,8.000,4.000,audio/vocals/seg003_vocals.wav,spk1,台词三'];
            L.saveMeta({ name: proj, mode: 'audio', folderName: 'vocals' });
            L.saveMarks(proj, { version: 1, marks: [] });
            await AV.open(proj);
            for (var i = 0; i < 60; i++) { await new Promise(r => setTimeout(r, 100)); if (document.querySelector('.av-top-title')) break; }
            AV._S.files = L.buildFileList(names, 'audio');
            var r = L.anchorsFromCsv(lines.join('\\n'), AV._S.files);
            AV._S.meta.segAnchors = r.anchors;
            L.saveChars(proj, { schema:'moyutai.charcards.v1', cards: [
                { id:'card-A', name:'阿明', global_desc:'g', prompt_extend:'p' },
                { id:'card-B', name:'小红', global_desc:'g2', prompt_extend:'p2' }
            ]});
            return JSON.stringify({ n: AV._S.files.length, ok: r.ok });
        } catch (err) { return 'ERR ' + (err && err.stack || err.message); }
    })()`);
    console.log('setup:', setup);
    const S0 = setup && setup.startsWith('{') ? JSON.parse(setup) : null;
    check('工程就绪 3 段', !!(S0 && S0.n === 3 && S0.ok), String(setup).slice(0, 120));

    /* ---- 1. 对 auto-2 设分割点(2s) + 并入前段，然后打开打标页 ---- */
    const T1 = await q(`(async function(){
        var L = window.__avLogic, AV = window.__av;
        AV._S.cur = 1;
        try { AV.selectSeg && AV.selectSeg(1); } catch (e0) {}
        await new Promise(function(r){ setTimeout(r, 300); });
        /* 无音频服务环境下步进/播放时钟不工作（apTime 恒 0），分割点用数据层 push；
         * 并入前段走真实 UI（_toggleMerge 自带 saveAll+renderList+renderBtnStates） */
        var all = [].slice.call(document.querySelectorAll('.av-ovl-btn'));
        var sp = all.filter(function(x){ return /分割点/.test(x.textContent); })[0];
        if (!sp) return 'NOSPLITBTN';
        AV._S.marks.marks.push({ id: 'sp97', type: 'split', seg: 'auto-2', at: 2, note: '' });
        AV._S.cur = 1;
        AV._toggleMerge && AV._toggleMerge();
        await new Promise(function(r){ setTimeout(r, 350); });
        var btns2 = [].slice.call(document.querySelectorAll('.av-ovl-btn'));
        var mgB2 = btns2.filter(function(x){ return /解除并入/.test(x.textContent); })[0];
        var chB = document.querySelector('.av-ovl-btn.av-charbtn');
        var mergedMark = AV._S.marks.marks.some(function(m){ return m.type==='merge_prev' && m.seg==='auto-2'; });
        var splitMark = AV._S.marks.marks.some(function(m){ return m.type==='split' && m.seg==='auto-2'; });
        return JSON.stringify({
            marksCoexist: mergedMark && splitMark,
            mergeBtnActive: !!mgB2,
            charDisabled: chB ? chB.disabled : null,
            charLabel: chB ? chB.textContent.trim() : ''
        });
    })()`);
    console.log('merge#1:', T1);
    const J1 = T1 && T1.startsWith('{') ? JSON.parse(T1) : null;
    check('分割点+并入前段同时存在', !!(J1 && J1.marksCoexist && J1.mergeBtnActive), JSON.stringify(J1));
    check('合并段打标按钮仍可用', !!(J1 && J1.charDisabled === false), JSON.stringify(J1));

    /* ---- 2. 打开打标页：不再被拦，头部区间显示「归上一段」且禁选 ---- */
    const T2 = await q(`(async function(){
        var AV = window.__av, L = window.__avLogic;
        var b = document.querySelector('.av-ovl-btn.av-charbtn');
        b.click();
        await new Promise(function(r){ setTimeout(r, 400); });
        var sheet = document.querySelector('.cgm-sheet.open');
        if (!sheet) return 'NOSHEET';
        var body = sheet.querySelector('.cgm-body');
        var rows = [].slice.call(body.querySelectorAll('div')).filter(function(d){
            return d.style.cursor && /s/.test(d.textContent) && d.textContent.indexOf('\u2013') >= 0;
        });
        var dump = rows.map(function(d){ return d.textContent.trim() + ' | ' + d.style.cursor; });
        var headRow = rows.filter(function(d){ return /归上一段/.test(d.textContent); })[0];
        var tailRows = rows.filter(function(d){ return !/归上一段/.test(d.textContent); });
        return JSON.stringify({
            opened: true,
            rowsTotal: rows.length,
            dump: dump,
            headBlocked: !!headRow,
            headNotClickable: headRow ? headRow.style.cursor === 'not-allowed' : null,
            tailClickable: tailRows.length > 0 && tailRows[0].style.cursor === 'pointer',
            langSelDisabledNone: true
        });
    })()`);
    console.log('editor#2:', T2);
    const J2 = T2 && T2.startsWith('{') ? JSON.parse(T2) : null;
    check('合并段能打开打标页', !!(J2 && J2.opened), JSON.stringify(J2));
    check('头部区间标注「归上一段」', !!(J2 && J2.headBlocked), JSON.stringify(J2));
    check('头部区间不可点击', !!(J2 && J2.headNotClickable === true), JSON.stringify(J2));
    check('其余区间可点击', !!(J2 && J2.tailClickable), JSON.stringify(J2));

    /* ---- 3. 区间2（at=2）填替换台词 + 选语言 → 保存 → 落区间字段 ---- */
    const T3 = await q(`(async function(){
        var AV = window.__av, L = window.__avLogic;
        var sheet = document.querySelector('.cgm-sheet.open');
        var body = sheet.querySelector('.cgm-body');
        /* 选区间 at=2 */
        var rows = [].slice.call(body.querySelectorAll('div')).filter(function(d){
            return d.style.cursor === 'pointer' && /2\\.00s/.test(d.textContent) && /\\u2013/.test(d.textContent);
        });
        if (!rows.length) return 'NOROW2';
        rows[0].click();
        await new Promise(function(r){ setTimeout(r, 150); });
        /* 选角色 小红 */
        var sels = [].slice.call(body.querySelectorAll('select'));
        var roleSel = sels.filter(function(s){ return [].slice.call(s.options).some(function(o){ return o.value === '小红'; }); })[0];
        roleSel.value = '小红';
        roleSel.dispatchEvent(new Event('change', { bubbles: true }));
        await new Promise(function(r){ setTimeout(r, 150); });
        /* 填替换台词 */
        var tas = [].slice.call(body.querySelectorAll('textarea'));
        var taNew = tas[tas.length - 1];
        taNew.value = '区2的替换台词';
        /* 选语言 粤语 */
        var langSel = sels.filter(function(s){ return [].slice.call(s.options).some(function(o){ return o.value === '粤语'; }); })[0];
        langSel.value = '粤语';
        langSel.dispatchEvent(new Event('change', { bubbles: true }));
        await new Promise(function(r){ setTimeout(r, 200); });
        var ok = [].slice.call(sheet.querySelectorAll('button')).filter(function(x){ return /保存/.test(x.textContent); })[0];
        ok.click();
        await new Promise(function(r){ setTimeout(r, 350); });
        var m = L.segCharRef(AV._S.marks, 'auto-2');
        var r2 = m && m.ranges && m.ranges.filter(function(r){ return Math.abs((r.at||0) - 2) < 1e-6; })[0];
        return JSON.stringify({
            hasRange2: !!r2,
            name: r2 && r2.name,
            textNew: r2 && r2.text_new,
            lang: r2 && r2.target_lang,
            regen: m && m.regen === true
        });
    })()`);
    console.log('save#3:', T3);
    const J3 = T3 && T3.startsWith('{') ? JSON.parse(T3) : null;
    check('区间2落了角色', !!(J3 && J3.hasRange2 && J3.name === '小红'), JSON.stringify(J3));
    check('区间2的替换台词独立', !!(J3 && J3.textNew === '区2的替换台词'), JSON.stringify(J3));
    check('区间2的语言独立（粤语）', !!(J3 && J3.lang === '粤语'), JSON.stringify(J3));
    check('regen 已置位', !!(J3 && J3.regen), JSON.stringify(J3));

    /* ---- 4. 重开弹层：头部区间不可打标，切区间字段跟随 ---- */
    const T4 = await q(`(async function(){
        var AV = window.__av, L = window.__avLogic;
        AV._S.cur = 1;
        try { AV.selectSeg && AV.selectSeg(1); } catch (e0) {}
        await new Promise(function(r){ setTimeout(r, 250); });
        document.querySelector('.av-ovl-btn.av-charbtn').click();
        await new Promise(function(r){ setTimeout(r, 400); });
        var sheet = document.querySelector('.cgm-sheet.open');
        var body = sheet.querySelector('.cgm-body');
        /* 默认应选中 at=2（头部被禁）；替换台词应回显区2的值 */
        var tas = [].slice.call(body.querySelectorAll('textarea'));
        var taNew = tas[tas.length - 1];
        /* 切到区间 2-4 行（同一行），确认 taNew 仍显示区2值，然后无更多区间可切（只有2个区间） */
        var sels = [].slice.call(body.querySelectorAll('select'));
        var langSel = sels.filter(function(s){ return [].slice.call(s.options).some(function(o){ return o.value === '粤语'; }); })[0];
        return JSON.stringify({
            defaultText: taNew.value,
            defaultLang: langSel.value,
            langDisabled: langSel.disabled
        });
    })()`);
    console.log('reopen#4:', T4);
    const J4 = T4 && T4.startsWith('{') ? JSON.parse(T4) : null;
    check('重开回显区2替换台词', !!(J4 && J4.defaultText === '区2的替换台词'), JSON.stringify(J4));
    check('重开回显区2语言', !!(J4 && J4.defaultLang === '粤语'), JSON.stringify(J4));
    check('语言下拉可用（非头部）', !!(J4 && J4.langDisabled === false), JSON.stringify(J4));

    /* ---- 5. 段列表：合并段头部区间显示「归上一段」 ---- */
    const T5 = await q(`(async function(){
        var AV = window.__av;
        [].slice.call(document.querySelectorAll('.cgm-sheet.open')).forEach(function(s){
            var x = s.querySelector('[data-close]'); if (x) x.click();
        });
        await new Promise(function(r){ setTimeout(r, 200); });
        var top = [].slice.call(document.querySelectorAll('.av-top-btn'));
        var spk = top.filter(function(b){ return /说话人/.test(b.textContent); })[0];
        if (!spk) return 'NOSPK';
        spk.click();
        await new Promise(function(r){ setTimeout(r, 450); });
        var sheet = document.querySelector('.cgm-sheet.open');
        var slB = [].slice.call(sheet.querySelectorAll('button')).filter(function(b){ return /段列表/.test(b.textContent); })[0];
        if (!slB) return 'NOBTN';
        slB.click();
        await new Promise(function(r){ setTimeout(r, 400); });
        var sheets = [].slice.call(document.querySelectorAll('.cgm-sheet.open'));
        var last = sheets[sheets.length - 1];
        var txt = last.textContent;
        return JSON.stringify({
            hasHeadNote: /归上一段/.test(txt),
            hasMerge: /并入前段/.test(txt)
        });
    })()`);
    console.log('seglist#5:', T5);
    const J5 = T5 && T5.startsWith('{') ? JSON.parse(T5) : null;
    check('段列表头部区间显示归上一段', !!(J5 && J5.hasHeadNote), JSON.stringify(J5));
    check('段列表并入角标仍在', !!(J5 && J5.hasMerge), JSON.stringify(J5));

    /* ---- 6. 导出：合并段头部不导出、区2带字段 ---- */
    const T6 = await q(`(async function(){
        var L = window.__avLogic, AV = window.__av;
        var out = L.buildExport(AV._S.meta, AV._S.marks, AV._S.files);
        var n2 = out.marks.filter(function(x){ return x.target === 'seg002_vocals'; })[0] || {};
        return JSON.stringify({
            merge: n2.merge_prev === true,
            chars: n2.chars || [],
            hasHead: n2.chars && n2.chars.some(function(c){ return c.at_seconds === undefined; }),
            r2: n2.chars && n2.chars.filter(function(c){ return c.at_seconds === 2; })[0]
        });
    })()`);
    console.log('export#6:', T6);
    const J6 = T6 && T6.startsWith('{') ? JSON.parse(T6) : null;
    check('合并段节点带 merge_prev', !!(J6 && J6.merge), JSON.stringify(J6));
    check('头部区间未导出', !!(J6 && J6.hasHead === false), JSON.stringify(J6 && J6.chars));
    check('区2条目带文本+语言', !!(J6 && J6.r2 && J6.r2.text_new === '区2的替换台词' && J6.r2.target_lang === '粤语'), JSON.stringify(J6 && J6.r2));

    console.log('\n=== v97 DOM: ' + pass + ' passed, ' + fail + ' failed ===');
} catch (err) {
    console.log('FATAL: ' + (err && err.stack || err));
    fail++;
} finally {
    cleanup();
    process.exit(fail ? 1 : 0);
}

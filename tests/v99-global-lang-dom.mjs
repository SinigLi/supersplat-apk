/* v99 DOM 探针：说话人页全局目标语言（一处） + 打标页区间级不受影响 */
'use strict';
import { spawn } from 'node:child_process';

const PORT = 4361, CDP = 9371;
const srv = spawn(process.execPath, ['tools/dev/staticsrv.cjs', 'www', String(PORT)], { stdio: 'ignore' });
const e = spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', [
    '--remote-debugging-port=' + CDP, '--headless=new', '--no-first-run', '--no-default-browser-check',
    '--user-data-dir=' + process.env.TEMP + '/edge_v99_globallang',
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
            var proj = 'v99lang';
            var names = ['seg001_vocals.wav','seg002_vocals.wav','seg003_vocals.wav'];
            var lines = ['段号,起点秒,时长秒,人声片段,说话人,台词',
                         '001,0.000,4.000,audio/vocals/seg001_vocals.wav,spk1,台词一',
                         '002,4.000,4.000,audio/vocals/seg002_vocals.wav,spk2,台词二',
                         '003,8.000,4.000,audio/vocals/seg003_vocals.wav,spk2,台词三'];
            L.saveMeta({ name: proj, mode: 'audio', folderName: 'vocals' });
            L.saveMarks(proj, { version: 1, marks: [] });
            await AV.open(proj);
            for (var i = 0; i < 60; i++) { await new Promise(r => setTimeout(r, 100)); if (document.querySelector('.av-top-title')) break; }
            AV._S.files = L.buildFileList(names, 'audio');
            var r = L.anchorsFromCsv(lines.join('\\n'), AV._S.files);
            AV._S.meta.segAnchors = r.anchors;
            L.saveChars(proj, { schema:'moyutai.charcards.v1', cards: [{ id:'card-A', name:'阿明', global_desc:'g', prompt_extend:'p' }] });
            return JSON.stringify({ n: AV._S.files.length, ok: r.ok, spks: Object.keys(r.anchors).length });
        } catch (err) { return 'ERR ' + (err && err.stack || err.message); }
    })()`);
    console.log('setup:', setup);
    check('工程就绪（两个说话人）', /"ok":true/.test(String(setup)), String(setup).slice(0, 110));

    /* ---- 说话人页：全局语言下拉只有一处 ---- */
    const T1 = await q(`(async function(){
        var AV = window.__av;
        var top = [].slice.call(document.querySelectorAll('.av-top-btn'));
        var spk = top.filter(function(b){ return /说话人/.test(b.textContent); })[0];
        if (!spk) return 'NOSPK';
        spk.click();
        await new Promise(function(r){ setTimeout(r, 450); });
        var sheet = document.querySelector('.cgm-sheet.open');
        if (!sheet) return 'NOSHEET';
        var body = sheet.querySelector('.cgm-body');
        var langSels = [].slice.call(body.querySelectorAll('select')).filter(function(s){
            return [].slice.call(s.options).some(function(o){ return o.value === '四川话'; });
        });
        var globalLabel = [].slice.call(body.querySelectorAll('div')).filter(function(d){
            return /全局/.test(d.textContent) && d.children.length === 0;
        })[0];
        /* 数说话人行数（每个含绑定信息的行） */
        var spkRows = [].slice.call(body.querySelectorAll('div')).filter(function(d){
            return d.style.cssText && d.style.cssText.indexOf('border:1px solid') >= 0;
        });
        return JSON.stringify({ langSels: langSels.length, hasGlobalLabel: !!globalLabel, spkRows: spkRows.length });
    })()`);
    console.log('speaker#1:', T1);
    const J1 = T1 && T1.startsWith('{') ? JSON.parse(T1) : null;
    check('语言下拉只有一处（不再每行一个）', !!(J1 && J1.langSels === 1), JSON.stringify(J1));
    check('标注「全局」', !!(J1 && J1.hasGlobalLabel), JSON.stringify(J1));

    /* ---- 改全局语言 → meta 持久化 + 打标页区间回落可见 ---- */
    const T2 = await q(`(async function(){
        var AV = window.__av, L = window.__avLogic;
        var sheet = document.querySelector('.cgm-sheet.open');
        var body = sheet.querySelector('.cgm-body');
        var sel = [].slice.call(body.querySelectorAll('select')).filter(function(s){
            return [].slice.call(s.options).some(function(o){ return o.value === '四川话'; });
        })[0];
        sel.value = '四川话';
        sel.dispatchEvent(new Event('change', { bubbles: true }));
        await new Promise(function(r){ setTimeout(r, 250); });
        return JSON.stringify({ metaLang: AV._S.meta.target_lang });
    })()`);
    console.log('set#2:', T2);
    const J2 = T2 && T2.startsWith('{') ? JSON.parse(T2) : null;
    check('全局设置生效', !!(J2 && J2.metaLang === '四川话'), JSON.stringify(J2));

    /* 打标页：区间未单独设置时语言下拉显示「未单独设置」（回落工程默认） */
    const T3 = await q(`(async function(){
        var AV = window.__av;
        [].slice.call(document.querySelectorAll('.cgm-sheet.open')).forEach(function(s){
            var x = s.querySelector('[data-close]'); if (x) x.click();
        });
        await new Promise(function(r){ setTimeout(r, 200); });
        AV._S.cur = 0;
        try { AV.selectSeg && AV.selectSeg(0); } catch (e0) {}
        await new Promise(function(r){ setTimeout(r, 250); });
        document.querySelector('.av-ovl-btn.av-charbtn').click();
        await new Promise(function(r){ setTimeout(r, 400); });
        var sheet = document.querySelector('.cgm-sheet.open');
        var sels = [].slice.call(sheet.querySelectorAll('select'));
        var langSel = sels.filter(function(s){ return [].slice.call(s.options).some(function(o){ return o.value === '四川话'; }); })[0];
        return JSON.stringify({ rangeLangSel: !!langSel, val: langSel ? langSel.value : null,
            firstOpt: langSel && langSel.options[0] ? langSel.options[0].textContent : '' });
    })()`);
    console.log('tag#3:', T3);
    const J3 = T3 && T3.startsWith('{') ? JSON.parse(T3) : null;
    check('打标页区间语言下拉在', !!(J3 && J3.rangeLangSel), JSON.stringify(J3));
    check('未单独设置时显示回落态', !!(J3 && J3.val === ''), JSON.stringify(J3));

    /* 导出：顶层 target_language 仍是工程级 */
    const T4 = await q(`(async function(){
        var L = window.__avLogic, AV = window.__av;
        var out = L.buildExport(AV._S.meta, AV._S.marks, AV._S.files);
        return JSON.stringify({ topLang: out.target_language });
    })()`);
    console.log('export#4:', T4);
    const J4 = T4 && T4.startsWith('{') ? JSON.parse(T4) : null;
    check('导出顶层 target_language（工程级）', !!(J4 && J4.topLang === '四川话'), JSON.stringify(J4));

    console.log('\n=== v99 DOM: ' + pass + ' passed, ' + fail + ' failed ===');
} catch (err) {
    console.log('FATAL: ' + (err && err.stack || err));
    fail++;
} finally {
    cleanup();
    process.exit(fail ? 1 : 0);
}

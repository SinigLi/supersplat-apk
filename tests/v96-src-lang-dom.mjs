/* v96 DOM 探针：原台词可编辑开关、中文台词显示与预填、目标语言下拉（打标页+说话人页） */
'use strict';
import { spawn } from 'node:child_process';

const ROOT = 'www';
const SRV = 'tools/dev/staticsrv.cjs';
const PORT = 4301, CDP = 9347;

const srv = spawn(process.execPath, [SRV, ROOT, String(PORT)], { stdio: 'ignore' });
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const e = spawn(EDGE, [
    '--remote-debugging-port=' + CDP, '--headless=new', '--no-first-run', '--no-default-browser-check',
    '--user-data-dir=' + process.env.TEMP + '/edge_v96_srcedit',
    '--window-size=900,560',
    'http://127.0.0.1:' + PORT + '/index.html',
], { stdio: 'ignore' });

let ws, id = 0; const pend = new Map();
let pass = 0, fail = 0;
const check = (n, c, extra) => {
    if (c) { pass++; console.log('PASS ' + n + (extra ? ' | ' + String(extra).slice(0, 160) : '')); }
    else { fail++; console.log('FAIL ' + n + (extra ? ' | ' + String(extra).slice(0, 200) : '')); }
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
            console.log('  [exc] ' + (d.exception && (d.exception.description || d.exception.value) || d.text).slice(0, 260));
        }
        return r.result?.value;
    };

    await send('Runtime.enable');
    await new Promise(r => setTimeout(r, 2400));

    /* 带「中文台词」列的工程 */
    const setup = await q(`(async function(){
        try {
            var L = window.__avLogic, AV = window.__av;
            var proj = 'v96src';
            var names = ['seg001_vocals.wav','seg002_vocals.wav'];
            var lines = ['段号,起点秒,时长秒,人声片段,说话人,台词,中文台词',
                         '001,0.000,4.000,audio/vocals/seg001_vocals.wav,spk1,hello world,你好世界',
                         '002,4.000,4.000,audio/vocals/seg002_vocals.wav,spk1,good morning,早上好'];
            L.saveMeta({ name: proj, mode: 'audio', folderName: 'vocals' });
            L.saveMarks(proj, { version: 1, marks: [] });
            await AV.open(proj);
            for (var i = 0; i < 60; i++) { await new Promise(r => setTimeout(r, 100)); if (document.querySelector('.av-top-title')) break; }
            AV._S.files = L.buildFileList(names, 'audio');
            var r = L.anchorsFromCsv(lines.join('\\n'), AV._S.files);
            AV._S.meta.segAnchors = r.anchors;
            L.saveChars(proj, { schema:'moyutai.charcards.v1', cards: [{ id:'card-A', name:'阿明', global_desc:'g', prompt_extend:'p' }] });
            return JSON.stringify({ n: AV._S.files.length, ok: r.ok, zh: r.anchors['auto-1'].text_zh });
        } catch (err) { return 'ERR ' + (err && err.stack || err.message); }
    })()`);
    console.log('setup:', setup);
    const S0 = setup && setup.startsWith('{') ? JSON.parse(setup) : null;
    check('工程就绪（带中文列）', !!(S0 && S0.n === 2 && S0.ok && S0.zh === '你好世界'), String(setup).slice(0, 140));

    /* ---- 1. 打标页：原台词默认只读、有「修改」复选框、中文台词显示、替换台词预填中文 ---- */
    const T1 = await q(`(async function(){
        var AV = window.__av;
        AV._S.cur = 0;
        try { AV.selectSeg && AV.selectSeg(0); } catch (e0) {}
        await new Promise(function(r){ setTimeout(r, 250); });
        var b = document.querySelector('.av-ovl-btn.av-charbtn');
        if (!b) return 'NOBTN';
        b.click();
        await new Promise(function(r){ setTimeout(r, 400); });
        var sheet = document.querySelector('.cgm-sheet.open');
        if (!sheet) return 'NOSHEET';
        var body = sheet.querySelector('.cgm-body');
        var cb = body.querySelector('input.avs-src-cb');
        var tas = [].slice.call(body.querySelectorAll('textarea'));
        var taSrc = tas[0], taNew = tas.filter(function(t){ return String(t.className).indexOf('avs-ta') >= 0; })[0]; /* v119 */
        var zhDiv = [].slice.call(body.querySelectorAll('textarea')).filter(function(d){
            /* v117：中文台词 div 升级为可编辑 textarea（老板 2026-12-10 0:40），断言同步 */
            return d.className && String(d.className).indexOf('avs-src') >= 0 && /你好世界/.test(d.value);
        })[0];
        return JSON.stringify({
            hasCb: !!cb,
            srcReadOnly: taSrc ? taSrc.readOnly : null,
            srcVal: taSrc ? taSrc.value : '',
            newPrefill: taNew ? taNew.value : '',
            zhShown: !!zhDiv,
            langSel: !!body.querySelector('select') && [].slice.call(body.querySelectorAll('select')).some(function(s){
                return [].slice.call(s.options).some(function(o){ return o.value === '四川话'; });
            })
        });
    })()`);
    console.log('tag#1:', T1);
    const J1 = T1 && T1.startsWith('{') ? JSON.parse(T1) : null;
    check('有「修改」复选框', !!(J1 && J1.hasCb), JSON.stringify(J1));
    check('原台词默认只读', !!(J1 && J1.srcReadOnly === true), JSON.stringify(J1 && J1.srcReadOnly));
    check('原台词=清单原文', !!(J1 && J1.srcVal === 'hello world'), JSON.stringify(J1 && J1.srcVal));
    check('替换台词预填了中文', !!(J1 && J1.newPrefill === '你好世界'), JSON.stringify(J1 && J1.newPrefill));
    check('中文台词区显示', !!(J1 && J1.zhShown), JSON.stringify(J1 && J1.zhShown));
    check('目标语言下拉（含四川话）', !!(J1 && J1.langSel), JSON.stringify(J1 && J1.langSel));

    /* ---- 2. 勾「修改」→ 可编辑；取消勾 → 回滚原文 ---- */
    const T2 = await q(`(async function(){
        var sheet = document.querySelector('.cgm-sheet.open');
        var body = sheet.querySelector('.cgm-body');
        var cb = body.querySelector('input.avs-src-cb');
        var tas = [].slice.call(body.querySelectorAll('textarea'));
        var taSrc = tas[0];
        cb.checked = true;
        cb.dispatchEvent(new Event('change', { bubbles: true }));
        await new Promise(function(r){ setTimeout(r, 100); });
        var editable = !taSrc.readOnly;
        taSrc.value = 'hello world（修正）';
        cb.checked = false;
        cb.dispatchEvent(new Event('change', { bubbles: true }));
        await new Promise(function(r){ setTimeout(r, 100); });
        return JSON.stringify({ editable: editable, rolledBack: taSrc.value === 'hello world', nowReadOnly: taSrc.readOnly });
    })()`);
    console.log('tag#2:', T2);
    const J2 = T2 && T2.startsWith('{') ? JSON.parse(T2) : null;
    check('勾选后可编辑', !!(J2 && J2.editable), JSON.stringify(J2));
    check('取消勾选回滚原文', !!(J2 && J2.rolledBack && J2.nowReadOnly), JSON.stringify(J2));

    /* ---- 3. 勾选改原文并保存 → text_src_edited 落 marks ---- */
    const T3 = await q(`(async function(){
        var L = window.__avLogic, AV = window.__av;
        var sheet = document.querySelector('.cgm-sheet.open');
        var body = sheet.querySelector('.cgm-body');
        var cb = body.querySelector('input.avs-src-cb');
        var tas = [].slice.call(body.querySelectorAll('textarea'));
        var taSrc = tas[0], taNew = tas.filter(function(t){ return String(t.className).indexOf('avs-ta') >= 0; })[0]; /* v119 */
        /* 同时把预填的替换台词清空 —— 验证「清空不写 text_new」逻辑 */
        taNew.value = '';
        cb.checked = true;
        cb.dispatchEvent(new Event('change', { bubbles: true }));
        taSrc.value = 'hello world（修正）';
        var ok = [].slice.call(sheet.querySelectorAll('button')).filter(function(x){ return /保存/.test(x.textContent); })[0];
        ok.click();
        await new Promise(function(r){ setTimeout(r, 300); });
        var m = L.segCharRef(AV._S.marks, 'auto-1');
        return JSON.stringify({
            srcEdited: m && m.text_src_edited === 'hello world（修正）',
            noTextNew: m && !m.text_new,
            noRegen: m && m.regen !== true
        });
    })()`);
    console.log('tag#3:', T3);
    const J3 = T3 && T3.startsWith('{') ? JSON.parse(T3) : null;
    check('改过的原台词落 text_src_edited', !!(J3 && J3.srcEdited), JSON.stringify(J3));
    check('预填未改 → 不写 text_new', !!(J3 && J3.noTextNew), JSON.stringify(J3));
    check('没改台词没打角色 → 不置 regen', !!(J3 && J3.noRegen), JSON.stringify(J3));

    /* ---- 4. 目标语言：选四川话 → meta 持久化，说话人页同步 ---- */
    const T4 = await q(`(async function(){
        var L = window.__avLogic, AV = window.__av;
        /* 重开打标页（上一轮已保存关闭） */
        AV._S.cur = 0;
        try { AV.selectSeg && AV.selectSeg(0); } catch (e0) {}
        await new Promise(function(r){ setTimeout(r, 250); });
        var b = document.querySelector('.av-ovl-btn.av-charbtn');
        b.click();
        await new Promise(function(r){ setTimeout(r, 350); });
        var sheet = document.querySelector('.cgm-sheet.open');
        var sels = [].slice.call(sheet.querySelectorAll('select'));
        var lang = sels.filter(function(s){ return [].slice.call(s.options).some(function(o){ return o.value === '四川话'; }); })[0];
        lang.value = '四川话';
        lang.dispatchEvent(new Event('change', { bubbles: true }));
        await new Promise(function(r){ setTimeout(r, 200); });
        var saved = AV._S.meta.target_lang;
        var okB = [].slice.call(sheet.querySelectorAll('button')).filter(function(x){ return /保存/.test(x.textContent); })[0];
        okB.click();
        await new Promise(function(r){ setTimeout(r, 300); });
        return JSON.stringify({ metaLang: saved });
    })()`);
    console.log('lang#4:', T4);
    const J4 = T4 && T4.startsWith('{') ? JSON.parse(T4) : null;
    check('打标页设置目标语言生效', !!(J4 && J4.metaLang === '四川话'), JSON.stringify(J4));

    const T5 = await q(`(async function(){
        var AV = window.__av;
        var top = [].slice.call(document.querySelectorAll('.av-top-btn'));
        var spk = top.filter(function(b){ return /说话人/.test(b.textContent); })[0];
        if (!spk) return 'NOSPK';
        spk.click();
        await new Promise(function(r){ setTimeout(r, 450); });
        var sheet = document.querySelector('.cgm-sheet.open');
        if (!sheet) return 'NOSHEET';
        var sel = [].slice.call(sheet.querySelectorAll('select')).filter(function(s){
            return [].slice.call(s.options).some(function(o){ return o.value === '粤语'; });
        })[0];
        if (!sel) return 'NOLANGSEL';
        var synced = sel.value === '四川话';
        sel.value = '粤语';
        sel.dispatchEvent(new Event('change', { bubbles: true }));
        await new Promise(function(r){ setTimeout(r, 200); });
        return JSON.stringify({ hasSel: true, syncedFromTagPage: synced, nowVal: AV._S.meta.target_lang });
    })()`);
    console.log('lang#5:', T5);
    const J5 = T5 && T5.startsWith('{') ? JSON.parse(T5) : null;
    check('说话人页有目标语言下拉', !!(J5 && J5.hasSel), JSON.stringify(J5));
    check('与打标页设置同步（四川话）', !!(J5 && J5.syncedFromTagPage), JSON.stringify(J5));
    check('说话人页改粤语也生效', !!(J5 && J5.nowVal === '粤语'), JSON.stringify(J5));

    /* 导出验证 target_language + text_src（注意：说话人弹层可能还开着，先关掉避免遮挡无关状态） */
    const T6 = await q(`(async function(){
        var L = window.__avLogic, AV = window.__av;
        var m = L.segCharRef(AV._S.marks, 'auto-1');
        var out = L.buildExport(AV._S.meta, AV._S.marks, AV._S.files);
        var n1 = out.marks.find(function(x){ return x.target === 'seg001_vocals'; }) || {};
        return JSON.stringify({ lang: out.target_language, inMarks: m && m.text_src_edited, src1: n1.text_src, keys: Object.keys(n1) });
    })()`);
    console.log('export#6:', T6);
    const J6 = T6 && T6.startsWith('{') ? JSON.parse(T6) : null;
    check('导出顶层 target_language', !!(J6 && J6.lang === '粤语'), JSON.stringify(J6));
    check('marks 里有 text_src_edited', !!(J6 && J6.inMarks === 'hello world（修正）'), JSON.stringify(J6));
    check('导出 text_src（改过的原台词）', !!(J6 && J6.src1 === 'hello world（修正）'), JSON.stringify(J6 && J6.keys));

    console.log('\n=== v96 DOM: ' + pass + ' passed, ' + fail + ' failed ===');
} catch (err) {
    console.log('FATAL: ' + (err && err.stack || err));
    fail++;
} finally {
    cleanup();
    process.exit(fail ? 1 : 0);
}

/* v95 DOM 探针：
 * 1) 段列表区间行有 ▶ 前缀、可点击，点击后触发解码/播放链路（音频服务未起时给明确 toast）
 * 2) 打标页无「需要重新生成音频」复选框，有使用说明
 * 3) 保存后 regen 自动置位：打角色 → regen；只填台词 → regen；清空不改变已有 regen
 * 4) 视频模式不受影响（regen 是音频打标页概念，视频侧走 openTagEditor）
 */
'use strict';
import { spawn } from 'node:child_process';

const ROOT = 'www';
const SRV = 'tools/dev/staticsrv.cjs';
const PORT = 4287, CDP = 9333;

const srv = spawn(process.execPath, [SRV, ROOT, String(PORT)], { stdio: 'ignore' });
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const e = spawn(EDGE, [
    '--remote-debugging-port=' + CDP, '--headless=new', '--no-first-run', '--no-default-browser-check',
    '--user-data-dir=' + process.env.TEMP + '/edge_v95_regplay',
    '--window-size=900,560',
    'http://127.0.0.1:' + PORT + '/index.html',
], { stdio: 'ignore' });

let ws, id = 0; const pend = new Map();
let pass = 0, fail = 0;
const check = (n, c, extra) => {
    if (c) { pass++; console.log('PASS ' + n + (extra ? ' | ' + extra : '')); }
    else { fail++; console.log('FAIL ' + n + (extra ? ' | ' + extra : '')); }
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
            console.log('  [exc] ' + (d.exception && (d.exception.description || d.exception.value) || d.text).slice(0, 300));
        }
        return r.result?.value;
    };

    await send('Runtime.enable');
    await new Promise(r => setTimeout(r, 2400));

    /* 准备 2 段音频工程 */
    const setup = await q(`(async function(){
        try {
            var L = window.__avLogic, AV = window.__av;
            var proj = 'v95play';
            var names = ['seg001_vocals.wav','seg002_vocals.wav'];
            var lines = ['段号,起点秒,时长秒,人声片段,说话人,台词',
                         '001,0.000,4.000,audio/vocals/seg001_vocals.wav,spk1,台词1',
                         '002,4.000,4.000,audio/vocals/seg002_vocals.wav,spk1,台词2'];
            L.saveMeta({ name: proj, mode: 'audio', folderName: 'vocals' });
            L.saveMarks(proj, { version: 1, marks: [] });
            await AV.open(proj);
            for (var i = 0; i < 60; i++) { await new Promise(r => setTimeout(r, 100)); if (document.querySelector('.av-top-title')) break; }
            AV._S.files = L.buildFileList(names, 'audio');
            var r = L.anchorsFromCsv(lines.join('\\n'), AV._S.files);
            AV._S.meta.segAnchors = r.anchors;
            L.saveChars(proj, { schema:'moyutai.charcards.v1', cards: [{ id:'card-A', name:'阿明', global_desc:'g', prompt_extend:'p' }] });
            return JSON.stringify({ n: AV._S.files.length, ok: r.ok });
        } catch (err) { return 'ERR ' + (err && err.stack || err.message); }
    })()`);
    console.log('setup:', setup);
    const S0 = setup && setup.startsWith('{') ? JSON.parse(setup) : null;
    check('工程就绪', !!(S0 && S0.n === 2 && S0.ok), String(setup).slice(0, 120));

    /* ---- 1. 段列表区间行有 ▶ 与可点击样式 ---- */
    const SL = await q(`(async function(){
        var AV = window.__av;
        AV._S.cur = 0;
        try { AV.selectSeg && AV.selectSeg(0); } catch (e0) {}
        await new Promise(function(r){ setTimeout(r, 250); });
        var top = [].slice.call(document.querySelectorAll('.av-top-btn'));
        var spk = top.filter(function(b){ return /说话人/.test(b.textContent); })[0];
        if (!spk) return 'NOSPK';
        spk.click();
        await new Promise(function(r){ setTimeout(r, 450); });
        var sheet = document.querySelector('.cgm-sheet.open');
        if (!sheet) return 'NOSHEET';
        var slB = [].slice.call(sheet.querySelectorAll('button')).filter(function(b){ return /段列表/.test(b.textContent); })[0];
        if (!slB) return 'NOSEGLISTBTN';
        slB.click();
        await new Promise(function(r){ setTimeout(r, 400); });
        var sheets = [].slice.call(document.querySelectorAll('.cgm-sheet.open'));
        var last = sheets[sheets.length - 1];
        if (!last) return 'NOSEGSHEET';
        var rows = [].slice.call(last.querySelectorAll('div')).filter(function(d){
            return d.style.cursor === 'pointer' && /\\u25B6|▶/.test(d.textContent);
        });
        var txt0 = rows.length ? rows[0].textContent.trim() : '';
        return JSON.stringify({ rows: rows.length, first: txt0, clickable: rows.length ? rows[0].style.cursor === 'pointer' : false });
    })()`);
    console.log('segList:', SL);
    const J1 = SL && SL.startsWith('{') ? JSON.parse(SL) : null;
    check('区间行带 ▶ 且可点', !!(J1 && J1.rows >= 1 && J1.clickable), JSON.stringify(J1));
    check('行首是 ▶ 图标', !!(J1 && /^▶/.test(J1.first || '')), JSON.stringify(J1 && J1.first));

    /* ---- 2. 点击区间行：音频服务未起 → 应有失败提示，但不崩、不白屏 ---- */
    const PLAY = await q(`(async function(){
        var out = {};
        var sheets = [].slice.call(document.querySelectorAll('.cgm-sheet.open'));
        var last = sheets[sheets.length - 1];
        var rows = [].slice.call(last.querySelectorAll('div')).filter(function(d){
            return d.style.cursor === 'pointer' && /▶/.test(d.textContent);
        });
        if (!rows.length) return 'NOROW';
        rows[0].click();
        await new Promise(function(r){ setTimeout(r, 600); });
        /* 找 toast：工程里 toast 是一个 class，抓最后出现的浮层文本 */
        var toasts = [].slice.call(document.querySelectorAll('div')).filter(function(d){
            return d.children.length === 0 && /播放失败|解码中|音频服务|找不到/.test(d.textContent) && d.textContent.length < 60;
        });
        out.toast = toasts.length ? toasts[toasts.length-1].textContent.trim() : '';
        out.pageAlive = !!document.querySelector('.av-top-title');
        return JSON.stringify(out);
    })()`);
    console.log('play:', PLAY);
    const J2 = PLAY && PLAY.startsWith('{') ? JSON.parse(PLAY) : null;
    check('点击后有反馈（toast）', !!(J2 && J2.toast && J2.toast.length > 0), JSON.stringify(J2));
    check('页面未崩溃', !!(J2 && J2.pageAlive), String(J2));

    /* 关掉弹层，准备打标页测试 */
    await q(`(function(){
        [].slice.call(document.querySelectorAll('.cgm-sheet.open')).forEach(function(s){
            var x = s.querySelector('[data-close]'); if (x) x.click();
        });
    })()`);

    /* ---- 3. 打标页：无复选框、有使用说明 ---- */
    const TAG = await q(`(async function(){
        var AV = window.__av;
        AV._S.cur = 0;
        try { AV.selectSeg && AV.selectSeg(0); } catch (e0) {}
        await new Promise(function(r){ setTimeout(r, 200); });
        var b = document.querySelector('.av-ovl-btn.av-charbtn');
        if (!b) return 'NOBTN';
        b.click();
        await new Promise(function(r){ setTimeout(r, 400); });
        var sheet = document.querySelector('.cgm-sheet.open');
        if (!sheet) return 'NOSHEET';
        var cbs = [].slice.call(sheet.querySelectorAll('input[type=checkbox]')).filter(function(c){
            return !c.closest('.avs-regen') === false || true;
        });
        var anyRegenCb = [].slice.call(sheet.querySelectorAll('label.avs-regen')).length > 0;
        var bodyTxt = sheet.querySelector('.cgm-body').textContent;
        return JSON.stringify({
            hasRegenCheckbox: anyRegenCb,
            checkboxCount: sheet.querySelectorAll('input[type=checkbox]').length,
            hasTip: /使用说明/.test(bodyTxt),
            tipMentionsRegen: /重新生成音频/.test(bodyTxt),
            tipMentionsSplit: /分割/.test(bodyTxt)
        });
    })()`);
    console.log('tag:', TAG);
    const J3 = TAG && TAG.startsWith('{') ? JSON.parse(TAG) : null;
    check('regen 复选框已删除', !!(J3 && J3.hasRegenCheckbox === false), JSON.stringify(J3));
    check('页面有使用说明', !!(J3 && J3.hasTip && J3.tipMentionsRegen && J3.tipMentionsSplit), JSON.stringify(J3));

    /* ---- 4. regen 自动推导：打角色 → regen=true ---- */
    const R1 = await q(`(async function(){
        var L = window.__avLogic, AV = window.__av;
        var sheet = document.querySelector('.cgm-sheet.open');
        var sel = sheet.querySelector('.cgm-body select');
        sel.value = '阿明';
        sel.dispatchEvent(new Event('change', { bubbles: true }));
        await new Promise(function(r){ setTimeout(r, 150); });
        var ok = [].slice.call(sheet.querySelectorAll('button')).filter(function(b){ return /保存/.test(b.textContent); })[0];
        ok.click();
        await new Promise(function(r){ setTimeout(r, 300); });
        var m = L.segCharRef(AV._S.marks, 'auto-1');
        return JSON.stringify({ regen: m && m.regen === true, hasRanges: L.segRangeList(AV._S.marks, 'auto-1', 4).length > 0 });
    })()`);
    console.log('regen#role:', R1);
    const J4 = R1 && R1.startsWith('{') ? JSON.parse(R1) : null;
    check('打了角色 → regen 自动置位', !!(J4 && J4.regen && J4.hasRanges), JSON.stringify(J4));

    /* ---- 5. 只填台词（无角色）→ regen=true 且落了文本条目 ---- */
    const R2 = await q(`(async function(){
        var L = window.__avLogic, AV = window.__av;
        /* 先清掉第 2 段一切标记，从零开始 */
        AV._S.marks.marks = AV._S.marks.marks.filter(function(m){ return m.seg !== 'auto-2'; });
        AV._S.cur = 1;
        try { AV.selectSeg && AV.selectSeg(1); } catch (e0) {}
        await new Promise(function(r){ setTimeout(r, 250); });
        var b = document.querySelector('.av-ovl-btn.av-charbtn');
        b.click();
        await new Promise(function(r){ setTimeout(r, 350); });
        var sheet = document.querySelector('.cgm-sheet.open');
        var ta = sheet.querySelector('.cgm-body textarea');
        ta.value = '替换后的台词';
        var ok = [].slice.call(sheet.querySelectorAll('button')).filter(function(x){ return /保存/.test(x.textContent); })[0];
        ok.click();
        await new Promise(function(r){ setTimeout(r, 300); });
        var m = L.segCharRef(AV._S.marks, 'auto-2');
        return JSON.stringify({
            entry: !!m,
            textNew: m && m.text_new === '替换后的台词',
            regen: m && m.regen === true,
            charsEmpty: m && (!m.chars || m.chars.length === 0) && (!m.ranges || !m.ranges.length)
        });
    })()`);
    console.log('regen#text:', R2);
    const J5 = R2 && R2.startsWith('{') ? JSON.parse(R2) : null;
    check('只填台词 → 落条目 + regen 置位', !!(J5 && J5.entry && J5.textNew && J5.regen), JSON.stringify(J5));

    /* ---- 6. 清空角色和台词后保存：已有 regen 不被移除（只置位不清位） ---- */
    const R3 = await q(`(async function(){
        var L = window.__avLogic, AV = window.__av;
        AV._S.cur = 1;
        try { AV.selectSeg && AV.selectSeg(1); } catch (e0) {}
        await new Promise(function(r){ setTimeout(r, 250); });
        var b = document.querySelector('.av-ovl-btn.av-charbtn');
        b.click();
        await new Promise(function(r){ setTimeout(r, 350); });
        var sheet = document.querySelector('.cgm-sheet.open');
        var ta = sheet.querySelector('.cgm-body textarea');
        ta.value = '';
        var ok = [].slice.call(sheet.querySelectorAll('button')).filter(function(x){ return /保存/.test(x.textContent); })[0];
        ok.click();
        await new Promise(function(r){ setTimeout(r, 300); });
        var m = L.segCharRef(AV._S.marks, 'auto-2');
        return JSON.stringify({ stillThere: !!m, regenKept: m && m.regen === true, textCleared: m && !m.text_new });
    })()`);
    console.log('regen#clear:', R3);
    const J6 = R3 && R3.startsWith('{') ? JSON.parse(R3) : null;
    check('清空后已有 regen 保留', !!(J6 && J6.stillThere && J6.regenKept && J6.textCleared), JSON.stringify(J6));

    console.log('\n=== v95 DOM: ' + pass + ' passed, ' + fail + ' failed ===');
} catch (err) {
    console.log('FATAL: ' + (err && err.stack || err));
    fail++;
} finally {
    cleanup();
    process.exit(fail ? 1 : 0);
}

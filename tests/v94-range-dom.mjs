/* v94 DOM 探针：区间级角色打标 + 段列表 + 并入前段禁打标
 *
 * 单测证明数据层对；这里证明界面上真的能点、能看、看得见。
 * 全部走真实 DOM，不做函数直调式的「假通过」。
 */
'use strict';
import { spawn } from 'node:child_process';

const ROOT = 'www';
const SRV = 'tools/dev/staticsrv.cjs';
const PORT = 4261, CDP = 9317;

const srv = spawn(process.execPath, [SRV, ROOT, String(PORT)], { stdio: 'ignore' });
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const e = spawn(EDGE, [
    '--remote-debugging-port=' + CDP, '--headless=new', '--no-first-run', '--no-default-browser-check',
    '--user-data-dir=' + process.env.TEMP + '/edge_v94_range',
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
    await new Promise(r => setTimeout(r, 2400));

    /* ---------- 准备：4 段音频工程 + 一张卡 ---------- */
    const setup = await q(`(async function(){
        try {
            var L = window.__avLogic, AV = window.__av;
            var proj = 'v94range';
            var names = ['seg001_vocals.wav','seg002_vocals.wav','seg003_vocals.wav','seg004_vocals.wav'];
            var lines = ['段号,起点秒,时长秒,人声片段,说话人,台词'];
            for (var j = 0; j < names.length; j++) {
                lines.push([String(j+1).padStart(3,'0'), (j*4).toFixed(3), '4.000',
                    'audio/vocals/' + names[j], 'spk1', '台词' + (j+1)].join(','));
            }
            L.saveMeta({ name: proj, mode: 'audio', folderName: 'vocals' });
            L.saveMarks(proj, { version: 1, marks: [] });
            await AV.open(proj);
            for (var i = 0; i < 60; i++) { await new Promise(r => setTimeout(r, 100)); if (document.querySelector('.av-top-title')) break; }
            AV._S.files = L.buildFileList(names, 'audio');
            var r = L.anchorsFromCsv(lines.join('\\n'), AV._S.files);
            AV._S.meta.segAnchors = r.anchors;
            L.saveChars(proj, { schema:'moyutai.charcards.v1', cards: [
                { id:'card-A', name:'阿明', global_desc:'男，30岁', prompt_extend:'pA' },
                { id:'card-B', name:'小红', global_desc:'女，25岁', prompt_extend:'pB' }
            ]});
            return JSON.stringify({ n: AV._S.files.length, ok: r.ok });
        } catch (err) { return 'ERR ' + (err && err.stack || err.message); }
    })()`);
    console.log('setup:', setup);
    const S0 = setup && setup.startsWith('{') ? JSON.parse(setup) : null;
    check('工程就绪 4 段', !!(S0 && S0.n === 4 && S0.ok), String(setup).slice(0, 200));

    /* 工具函数：选中第 n 段并打开打标弹层 */
    const openEditor = (idx) => q(`(async function(){
        var AV = window.__av;
        AV._S.cur = ${idx};
        try { AV.selectSeg && AV.selectSeg(${idx}); } catch (e0) {}
        await new Promise(function(r){ setTimeout(r, 200); });
        var btns = [].slice.call(document.querySelectorAll('.av-ovl-btn'));
        var b = btns.filter(function(x){ return /角色打标/.test(x.textContent); })[0];
        if (!b) return 'NOBTN';
        if (b.disabled) return JSON.stringify({ disabled: true, label: b.textContent.trim() });
        b.click();
        await new Promise(function(r){ setTimeout(r, 400); });
        var sheet = document.querySelector('.cgm-sheet.open');
        if (!sheet) return 'NOSHEET';
        var body = sheet.querySelector('.cgm-body');
        var sel = body.querySelector('select');
        return JSON.stringify({
            disabled: false,
            title: sheet.querySelector('.cgm-head .ttl').textContent,
            opts: sel ? sel.options.length : 0,
            multi: !!body.querySelector('input[type=checkbox][class*=role], .avs-role-cb'),
            rangeRows: [].slice.call(body.querySelectorAll('div')).filter(function(d){
                return /\\ds? \\u2013|\\u7ED3\\u5C3E/.test(d.textContent) && d.style.cursor === 'pointer';
            }).map(function(d){ return d.textContent.trim(); })
        });
    })()`);

    /* ---------- 1. 无分割点 = 一个区间，单选 ---------- */
    const E1 = await openEditor(0);
    console.log('editor#1:', E1);
    const J1 = E1 && E1.startsWith('{') ? JSON.parse(E1) : null;
    check('打标弹层能打开', !!(J1 && !J1.disabled), String(E1).slice(0, 120));
    check('无分割点只显示 1 个区间', !!(J1 && J1.rangeRows.length === 1), JSON.stringify(J1 && J1.rangeRows));
    check('下拉 = 未打标 + 2 张卡（无多选框）', !!(J1 && J1.opts === 3 && J1.multi === false), JSON.stringify(J1 && { opts: J1.opts, multi: J1.multi }));

    /* 选阿明 → 确认只有一个区间角色 */
    const A1 = await q(`(async function(){
        var sheet = document.querySelector('.cgm-sheet.open');
        if (!sheet) return 'NOSHEET';
        var sel = sheet.querySelector('.cgm-body select');
        sel.value = '阿明';
        sel.dispatchEvent(new Event('change', { bubbles: true }));
        await new Promise(function(r){ setTimeout(r, 200); });
        var ok = [].slice.call(sheet.querySelectorAll('button')).filter(function(b){ return /保存/.test(b.textContent); })[0];
        ok.click();
        await new Promise(function(r){ setTimeout(r, 300); });
        var L = window.__avLogic, AV = window.__av;
        var seg = AV._S.files[0].label;
        var list = L.segRangeList(AV._S.marks, seg, 4);
        return JSON.stringify({ seg: seg, list: list.map(function(x){ return x.name + '@' + x.at; }) });
    })()`);
    console.log('apply#1:', A1);
    const B1 = A1 && A1.startsWith('{') ? JSON.parse(A1) : null;
    check('整段只绑一个角色', !!(B1 && B1.list.length === 1 && /阿明/.test(B1.list[0])), JSON.stringify(B1 && B1.list));

    /* ---------- 2. 加分割点 → 两个区间，各自打标 ---------- */
    const S2 = await q(`(async function(){
        var L = window.__avLogic, AV = window.__av;
        var seg = AV._S.files[0].label;
        AV._S.marks.marks.push({ id:'sp1', type:'split', seg: seg, at: 2 });
        AV._S.cur = 0;
        try { AV.selectSeg && AV.selectSeg(0); } catch (e0) {}
        await new Promise(function(r){ setTimeout(r, 250); });
        var btns = [].slice.call(document.querySelectorAll('.av-ovl-btn'));
        var b = btns.filter(function(x){ return /角色打标/.test(x.textContent); })[0];
        b.click();
        await new Promise(function(r){ setTimeout(r, 400); });
        var sheet = document.querySelector('.cgm-sheet.open');
        if (!sheet) return 'NOSHEET';
        var body = sheet.querySelector('.cgm-body');
        var rows = [].slice.call(body.querySelectorAll('div')).filter(function(d){
            return d.style.cursor === 'pointer';
        });
        var info = rows.map(function(d){ return d.textContent.trim(); });
        /* 点第二个区间，选小红 */
        if (rows.length < 2) return JSON.stringify({ rows: info });
        rows[1].click();
        await new Promise(function(r){ setTimeout(r, 150); });
        var sel = body.querySelector('select');
        sel.value = '小红';
        sel.dispatchEvent(new Event('change', { bubbles: true }));
        await new Promise(function(r){ setTimeout(r, 200); });
        var ok = [].slice.call(sheet.querySelectorAll('button')).filter(function(x){ return /保存/.test(x.textContent); })[0];
        ok.click();
        await new Promise(function(r){ setTimeout(r, 300); });
        var list = L.segRangeList(AV._S.marks, seg, 4);
        return JSON.stringify({ rows: info, list: list.map(function(x){ return x.name + '@' + x.at; }) });
    })()`);
    console.log('split#2:', S2);
    const C2 = S2 && S2.startsWith('{') ? JSON.parse(S2) : null;
    check('分割后显示 2 个区间', !!(C2 && C2.rows.length === 2), JSON.stringify(C2 && C2.rows));
    check('两区间各一个角色', !!(C2 && C2.list.length === 2 && /阿明/.test(C2.list[0]) && /小红/.test(C2.list[1])), JSON.stringify(C2 && C2.list));

    /* ---------- 3. 并入前段 → 打标按钮禁用 ---------- */
    const M3 = await q(`(async function(){
        var AV = window.__av;
        AV._S.cur = 1;
        try { AV.selectSeg && AV.selectSeg(1); } catch (e0) {}
        await new Promise(function(r){ setTimeout(r, 300); });
        /* 走真实 UI：点「并入前段」 */
        var all = [].slice.call(document.querySelectorAll('.av-ovl-btn'));
        var mg = all.filter(function(x){ return /并入前段/.test(x.textContent); })[0];
        if (!mg) return 'NOMERGEBTN';
        mg.click();
        await new Promise(function(r){ setTimeout(r, 400); });
        var b = document.querySelector('.av-ovl-btn.av-charbtn');
        var merged = !!(AV._S.marks.marks || []).filter(function(m){
            return m.type === 'merge_prev' && m.seg === AV._S.files[1].label;
        }).length;
        return JSON.stringify({ mergeMark: merged, found: !!b, disabled: b ? b.disabled : null, label: b ? b.textContent.trim() : '', opacity: b ? b.style.opacity : '' });
    })()`);
    console.log('merge#3:', M3);
    const D3 = M3 && M3.startsWith('{') ? JSON.parse(M3) : null;
    check('并入前段标记已写入', !!(D3 && D3.mergeMark === true), JSON.stringify(D3));
    check('并入前段后打标按钮置灰', !!(D3 && D3.disabled === true), JSON.stringify(D3));
    check('按钮文案说明不能打标', !!(D3 && /不打标|并入/.test(D3.label)), String(D3 && D3.label));

    /* ---------- 4. 说话人弹层有「段列表」按钮，点开能看到段+角色 ---------- */
    const SL = await q(`(async function(){
        var AV = window.__av, L = window.__avLogic;
        AV._S.cur = 0;
        try { AV.selectSeg && AV.selectSeg(0); } catch (e0) {}
        await new Promise(function(r){ setTimeout(r, 200); });
        var top = [].slice.call(document.querySelectorAll('.av-top-btn'));
        var spk = top.filter(function(b){ return /说话人/.test(b.textContent); })[0];
        if (!spk) return 'NOSPK';
        spk.click();
        await new Promise(function(r){ setTimeout(r, 450); });
        var sheet = document.querySelector('.cgm-sheet.open');
        if (!sheet) return 'NOSHEET';
        var btns = [].slice.call(sheet.querySelectorAll('button'));
        var slB = btns.filter(function(b){ return /段列表/.test(b.textContent); });
        if (!slB.length) return JSON.stringify({ hasBtn: false, labels: btns.map(function(b){return b.textContent.trim();}) });
        slB[0].click();
        await new Promise(function(r){ setTimeout(r, 400); });
        var s2 = [].slice.call(document.querySelectorAll('.cgm-sheet.open'));
        var last = s2[s2.length - 1];
        var txt = last ? last.textContent : '';
        return JSON.stringify({
            hasBtn: true,
            hasSegRows: /共 \\d+ 段/.test(txt),
            showsRange: /\\u2013|\\u7ED3\\u5C3E/.test(txt),
            showsRole: /阿明|小红/.test(txt),
            head: last ? (last.querySelector('.cgm-head .ttl') || {}).textContent : ''
        });
    })()`);
    console.log('segList#4:', SL);
    const F4 = SL && SL.startsWith('{') ? JSON.parse(SL) : null;
    check('说话人弹层有「段列表」按钮', !!(F4 && F4.hasBtn === true), String(SL).slice(0, 150));
    check('段列表显示段数', !!(F4 && F4.hasSegRows), JSON.stringify(F4));
    check('段列表显示区间时间', !!(F4 && F4.showsRange), JSON.stringify(F4));
    check('段列表显示已绑角色', !!(F4 && F4.showsRole), JSON.stringify(F4));

    /* ---------- 5. 删掉分割点后过期区间被清理 ---------- */
    const PR = await q(`(async function(){
        var L = window.__avLogic, AV = window.__av;
        var seg = AV._S.files[0].label;
        var before = L.segRangeList(AV._S.marks, seg, 4).length;
        AV._S.marks.marks = AV._S.marks.marks.filter(function(m){ return !(m.type === 'split' && m.seg === seg); });
        var r = L.pruneRanges(AV._S.marks, seg, 4);
        var after = L.segRangeList(AV._S.marks, seg, 4);
        return JSON.stringify({ before: before, dropped: r.dropped, after: after.map(function(x){ return x.name + '@' + x.at; }) });
    })()`);
    console.log('prune#5:', PR);
    const G5 = PR && PR.startsWith('{') ? JSON.parse(PR) : null;
    check('删切点前有 2 个区间', !!(G5 && G5.before === 2), JSON.stringify(G5));
    check('删切点后清掉 1 个过期区间', !!(G5 && G5.dropped === 1 && G5.after.length === 1), JSON.stringify(G5 && G5.after));

    /* ---------- 6. 视频侧零回归 ---------- */
    const V6 = await q(`(async function(){
        var L = window.__avLogic, AV = window.__av;
        L.saveMeta({ name:'v94vid', mode:'video', folderName:'clips', fps:25 });
        L.saveMarks('v94vid', { version:1, marks:[] });
        await AV.open('v94vid');
        for (var i=0;i<40;i++){ await new Promise(function(r){setTimeout(r,100);}); if (document.querySelector('.av-top-title')) break; }
        AV._S.files = L.buildFileList(['shot001.mp4','shot002.mp4'], 'video');
        AV._S.cur = 0;
        try { AV.selectSeg && AV.selectSeg(0); } catch(e0) {}
        for (var j = 0; j < 30; j++) {
            if (document.querySelector('.av-ovl-btn.av-charbtn')) break;
            await new Promise(function(r){ setTimeout(r, 100); });
        }
        var b = document.querySelector('.av-ovl-btn.av-charbtn');
        return JSON.stringify({ mode: AV._S.meta.mode, project: AV._S.project,
            mergeMarks: (AV._S.marks.marks||[]).filter(function(m){return m.type==='merge_prev';})
                .map(function(m){return m.seg;}),
            curSeg: (AV._S.files[AV._S.cur]||{}).label,
            tagBtn: !!b, tagDisabled: b ? b.disabled : null, tagLabel: b ? b.textContent.trim() : '' });
    })()`);
    console.log('video#6:', V6);
    const H6 = V6 && V6.startsWith('{') ? JSON.parse(V6) : null;
    check('视频模式打标按钮不受影响', !!(H6 && H6.tagBtn && H6.tagDisabled !== true), JSON.stringify(H6));

    console.log('\n=== v94 DOM: ' + pass + ' passed, ' + fail + ' failed ===');
} catch (err) {
    console.log('FATAL: ' + (err && err.stack || err));
    fail++;
} finally {
    cleanup();
    process.exit(fail ? 1 : 0);
}

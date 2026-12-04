/* v98 探针：切区间暂存未保存编辑（老板 09:13 bug） */
'use strict';
import { spawn } from 'node:child_process';

const PORT = 4341, CDP = 9365;
const srv = spawn(process.execPath, ['tools/dev/staticsrv.cjs', 'www', String(PORT)], { stdio: 'ignore' });
const e = spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', [
    '--remote-debugging-port=' + CDP, '--headless=new', '--no-first-run', '--no-default-browser-check',
    '--user-data-dir=' + process.env.TEMP + '/edge_v98_stash',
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
            var proj = 'v98stash';
            var names = ['seg001_vocals.wav','seg002_vocals.wav'];
            var lines = ['段号,起点秒,时长秒,人声片段,说话人,台词',
                         '001,0.000,8.000,audio/vocals/seg001_vocals.wav,spk1,台词一',
                         '002,8.000,4.000,audio/vocals/seg002_vocals.wav,spk1,台词二'];
            L.saveMeta({ name: proj, mode: 'audio', folderName: 'vocals' });
            L.saveMarks(proj, { version: 1, marks: [] });
            await AV.open(proj);
            for (var i = 0; i < 60; i++) { await new Promise(r => setTimeout(r, 100)); if (document.querySelector('.av-top-title')) break; }
            AV._S.files = L.buildFileList(names, 'audio');
            var r = L.anchorsFromCsv(lines.join('\\n'), AV._S.files);
            AV._S.meta.segAnchors = r.anchors;
            L.saveChars(proj, { schema:'moyutai.charcards.v1', cards: [
                { id:'card-A', name:'阿明', global_desc:'g', prompt_extend:'p' }
            ]});
            /* 两段各打一个分割点（at=4 / at=2）→ 每段两个区间 */
            AV._S.marks.marks.push({ id:'sp1', type:'split', seg:'auto-1', at:4, note:'' });
            AV._S.marks.marks.push({ id:'sp2', type:'split', seg:'auto-2', at:2, note:'' });
            return JSON.stringify({ n: AV._S.files.length, ok: r.ok });
        } catch (err) { return 'ERR ' + (err && err.stack || err.message); }
    })()`);
    console.log('setup:', setup);
    check('工程就绪', /"n":2,"ok":true/.test(String(setup)), String(setup).slice(0, 100));

    /* ---- 核心 bug 复现：区间1 填台词+选语言 → 不保存 → 切区间2 → 切回区间1 → 字段还在 ---- */
    const T1 = await q(`(async function(){
        var AV = window.__av, L = window.__avLogic;
        AV._S.cur = 0;
        try { AV.selectSeg && AV.selectSeg(0); } catch (e0) {}
        await new Promise(function(r){ setTimeout(r, 250); });
        document.querySelector('.av-ovl-btn.av-charbtn').click();
        await new Promise(function(r){ setTimeout(r, 400); });
        var sheet = document.querySelector('.cgm-sheet.open');
        var body = sheet.querySelector('.cgm-body');
        function rowAt(sec) {
            return [].slice.call(body.querySelectorAll('div')).filter(function(d){
                return d.style.cursor === 'pointer' && d.textContent.indexOf(sec + 's') >= 0 && d.textContent.indexOf('\\u2013') >= 0;
            })[0];
        }
        /* 选中区间 0（0.00s 开头行） */
        var r0 = [].slice.call(body.querySelectorAll('div')).filter(function(d){
            return d.style.cursor === 'pointer' && /^0\\.00s/.test(d.textContent.trim());
        })[0];
        if (!r0) return 'NOROW0';
        r0.click();
        await new Promise(function(r){ setTimeout(r, 150); });
        /* 选角色 */
        var sels = [].slice.call(body.querySelectorAll('select'));
        var roleSel = sels.filter(function(s){ return [].slice.call(s.options).some(function(o){ return o.value === '阿明'; }); })[0];
        roleSel.value = '阿明';
        roleSel.dispatchEvent(new Event('change', { bubbles: true }));
        await new Promise(function(r){ setTimeout(r, 120); });
        /* 填替换台词 */
        var tas = [].slice.call(body.querySelectorAll('textarea'));
        var taNew = tas[tas.length - 1];
        taNew.value = '区间1的台词';
        /* 选语言 粤语 */
        var langSel = sels.filter(function(s){ return [].slice.call(s.options).some(function(o){ return o.value === '粤语'; }); })[0];
        langSel.value = '粤语';
        langSel.dispatchEvent(new Event('change', { bubbles: true }));
        await new Promise(function(r){ setTimeout(r, 150); });
        /* 切到区间 4（不保存） */
        var r4 = [].slice.call(body.querySelectorAll('div')).filter(function(d){
            return d.style.cursor === 'pointer' && /^4\\.00s/.test(d.textContent.trim());
        })[0];
        if (!r4) return 'NOROW4';
        r4.click();
        await new Promise(function(r){ setTimeout(r, 150); });
        var tas2 = [].slice.call(body.querySelectorAll('textarea'));
        var taNew2 = tas2[tas2.length - 1];
        var afterSwitch = taNew2.value;
        /* 切回区间 0 */
        var r0b = [].slice.call(body.querySelectorAll('div')).filter(function(d){
            return d.style.cursor === 'pointer' && /^0\\.00s/.test(d.textContent.trim());
        })[0];
        r0b.click();
        await new Promise(function(r){ setTimeout(r, 150); });
        var tas3 = [].slice.call(body.querySelectorAll('textarea'));
        var taNew3 = tas3[tas3.length - 1];
        var sels3 = [].slice.call(body.querySelectorAll('select'));
        var langSel3 = sels3.filter(function(s){ return [].slice.call(s.options).some(function(o){ return o.value === '粤语'; }); })[0];
        return JSON.stringify({
            switchedAway: afterSwitch === '',
            backText: taNew3.value,
            backLang: langSel3.value
        });
    })()`);
    console.log('stash#1:', T1);
    const J1 = T1 && T1.startsWith('{') ? JSON.parse(T1) : null;
    check('切走后区间2字段是空的（正确隔离）', !!(J1 && J1.switchedAway), JSON.stringify(J1));
    check('切回后台词还在（不丢稿）', !!(J1 && J1.backText === '区间1的台词'), JSON.stringify(J1));
    check('切回后语言还在（粤语）', !!(J1 && J1.backLang === '粤语'), JSON.stringify(J1));

    /* ---- 保存后数据正确 ---- */
    const T2 = await q(`(async function(){
        var AV = window.__av, L = window.__avLogic;
        var sheet = document.querySelector('.cgm-sheet.open');
        var ok = [].slice.call(sheet.querySelectorAll('button')).filter(function(x){ return /保存/.test(x.textContent); })[0];
        ok.click();
        await new Promise(function(r){ setTimeout(r, 350); });
        var m = L.segCharRef(AV._S.marks, 'auto-1');
        var r0 = m && m.ranges && m.ranges.filter(function(r){ return Math.abs((r.at||0)) < 1e-6; })[0];
        var r4 = m && m.ranges && m.ranges.filter(function(r){ return Math.abs((r.at||0) - 4) < 1e-6; })[0];
        return JSON.stringify({
            r0text: r0 && r0.text_new,
            r0lang: r0 && r0.target_lang,
            r0name: r0 && r0.name,
            r4empty: m && m.ranges && m.ranges.filter(function(r){ return Math.abs((r.at||0) - 4) < 1e-6; }).every(function(r){ return !r.text_new && !r.name; })
        });
    })()`);
    console.log('save#2:', T2);
    const J2 = T2 && T2.startsWith('{') ? JSON.parse(T2) : null;
    check('保存后区间0台词落盘', !!(J2 && J2.r0text === '区间1的台词'), JSON.stringify(J2));
    check('保存后区间0语言落盘', !!(J2 && J2.r0lang === '粤语'), JSON.stringify(J2));
    check('保存后区间0角色落盘', !!(J2 && J2.r0name === '阿明'), JSON.stringify(J2));
    check('区间4仍为空（隔离正确）', !!(J2 && J2.r4empty), JSON.stringify(J2));

    console.log('\n=== v98 DOM: ' + pass + ' passed, ' + fail + ' failed ===');
} catch (err) {
    console.log('FATAL: ' + (err && err.stack || err));
    fail++;
} finally {
    cleanup();
    process.exit(fail ? 1 : 0);
}

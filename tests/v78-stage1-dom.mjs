/* v78 DOM 探针：阶段 1 音频 UI 行为（F-04 / F-05 / F-06 / F-07 / F-18）
 *
 * 为什么必须有这一层：阶段 1 改的全是 UI 接线。单测只能证明函数对，
 * 证明不了「按钮真的被隐藏了」「点保存真的写进去了」。这跟 QA 首轮抓到的
 * 「29/29 全绿但功能一次没生效」是同一类风险，所以这里全部走真实 DOM 与真实点击。
 */
'use strict';
import { spawn } from 'node:child_process';

const ROOT = 'www';
const SRV = 'tools/dev/staticsrv.cjs';
const PORT = 4247, CDP = 9303;

const srv = spawn(process.execPath, [SRV, ROOT, String(PORT)], { stdio: 'ignore' });
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const e = spawn(EDGE, [
    '--remote-debugging-port=' + CDP, '--headless=new', '--no-first-run', '--no-default-browser-check',
    '--user-data-dir=' + process.env.TEMP + '/edge_v78_stage1',
    '--window-size=900,420',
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
    const q = async expr => (await send('Runtime.evaluate', {
        expression: expr, returnByValue: true, awaitPromise: true
    })).result?.value;

    await send('Runtime.enable');
    await new Promise(r => setTimeout(r, 2200));

    /* ---- 准备：造一个音频工程，28 段真实命名 + 真实清单锚点 ---- */
    const setup = await q(`(async function(){
        try {
            var L = window.__avLogic, AV = window.__av;
            var proj = 'v78audio';
            var names = [];
            for (var k = 1; k <= 28; k++) names.push('seg' + String(k).padStart(3,'0') + '_vocals.wav');
            /* 生成一份与真文件对齐的清单文本 */
            var lines = ['段号,起点时间码,终点时间码,起点秒,终点秒,时长秒,人声片段,背景片段,原声片段,说话人,台词'];
            for (var j = 0; j < names.length; j++) {
                var st = 19.983 + j * 4.0;
                lines.push([String(j+1).padStart(3,'0'),'','',st.toFixed(3),(st+3.05).toFixed(3),'3.050',
                  'audio/vocals/' + names[j],'audio/bgm/','audio/original/','S0' + (1 + j % 3),'台词' + (j+1)].join(','));
            }
            L.saveMeta({ name: proj, mode: 'audio', folderName: 'vocals' });
            L.saveMarks(proj, { version: 1, marks: [] });
            await AV.open(proj);
            for (var i = 0; i < 60; i++) { await new Promise(r => setTimeout(r, 100)); if (document.querySelector('.av-top-title')) break; }
            AV._S.files = L.buildFileList(names, 'audio');
            /* 走真实解析链路 */
            var r = L.anchorsFromCsv(lines.join('\\n'), AV._S.files);
            AV._S.meta.segAnchors = r.anchors;
            return JSON.stringify({ n: AV._S.files.length, anchors: Object.keys(r.anchors).length,
                ok: r.ok, unmatched: r.unmatched.length });
        } catch (err) { return 'ERR ' + (err && err.stack || err.message); }
    })()`);
    console.log('setup:', setup);
    const S0 = setup && setup.startsWith('{') ? JSON.parse(setup) : null;
    check('音频工程就绪', !!(S0 && S0.n === 28), String(setup).slice(0, 200));
    check('清单锚点 28 段全对上', !!(S0 && S0.ok && S0.anchors === 28), JSON.stringify(S0));

    /* ---- F-07：音频模式下「多帧点」按钮必须不可见 ---- */
    const multiHidden = await q(`(function(){
        var btns = [].slice.call(document.querySelectorAll('.av-ovl-btn'));
        var b = btns.filter(function (x) { return (x.textContent || '').indexOf('多帧') >= 0; })[0];
        if (!b) return { found: false };
        return { found: true, disp: getComputedStyle(b).display, visible: b.getBoundingClientRect().height > 0 };
    })()`);
    console.log('multi:', JSON.stringify(multiHidden));
    check('音频模式隐藏多帧点按钮', !!(multiHidden && multiHidden.found && multiHidden.disp === 'none' && !multiHidden.visible),
        JSON.stringify(multiHidden));

    /* ---- F-04：真实点击「角色打标」→ 弹段级编辑器 → 勾角色 → 保存 → 数据落库 ---- */
    const tagged = await q(`(async function(){
        try {
            var L = window.__avLogic, AV = window.__av;
            /* 需要至少一张角色卡 */
            if (!window.CCG || !window.CC) return 'ERR no cardgroup module';
            var cards = window.CC.normalize({ schema:'moyutai.charcards.v1', orig_char_descs:[], dest_char_descs:[],
                cards:[{ id:'c1', name:'女主', tag:'', img:'' }, { id:'c2', name:'配角', tag:'', img:'' }] });
            var g = window.CCG.importPack('V78-' + Date.now(), cards);
            AV._S.meta.charGroupRef = g.id;
            AV._S.cur = 2;   /* 第 3 段 */

            var btn = [].slice.call(document.querySelectorAll('.av-ovl-btn'))
                .filter(function (x) { return (x.textContent || '').indexOf('角色打标') >= 0; })[0];
            if (!btn) return 'ERR no tag button';
            btn.click();
            for (var i = 0; i < 30; i++) { await new Promise(function(r){ setTimeout(r, 50); }); if (document.querySelector('.cgm-sheet')) break; }
            var sheet = document.querySelector('.cgm-sheet');
            if (!sheet) return 'ERR no sheet';
            /* v92：角色已改成下拉（.avs-addsel），先选一项触发 change；
             * 剩下的 checkbox 只有「需要重新生成音频」一个。 */
            var selRole = sheet.querySelector('select.avs-addsel');
            if (!selRole) return 'ERR no role select in sheet';
            var pick = null;
            for (var si = 1; si < selRole.options.length; si++) {
                if (selRole.options[si].value) { pick = selRole.options[si].value; break; }
            }
            if (!pick) return 'ERR role select has no option';
            selRole.value = pick;
            selRole.dispatchEvent(new Event('change'));
            var chipsNow = sheet.querySelectorAll('.avs-chip').length;
            if (!chipsNow) return 'ERR chip not rendered after select';
            var cb = sheet.querySelectorAll('input[type=checkbox]');
            var regen = cb.length ? cb[cb.length - 1] : null;
            if (regen) { regen.checked = true; regen.dispatchEvent(new Event('change')); }
            var ta = sheet.querySelector('textarea');
            var hasTa = !!ta;
            if (ta) { ta.value = '改好的台词'; }
            var saveBtn = [].slice.call(sheet.querySelectorAll('button'))
                .filter(function (x) { return (x.textContent || '') === '保存'; })[0];
            if (!saveBtn) return 'ERR no save button';
            saveBtn.click();
            await new Promise(function(r){ setTimeout(r, 200); });

            var seg = AV._S.files[AV._S.cur].label;
            var m = L.segCharRef(AV._S.marks, seg);
            return JSON.stringify({ seg: seg, hasTa: hasTa,
                chars: m ? (m.chars || []).map(function(c){return c.name;}) : null,
                start: m ? m.start_seconds : null,
                dur: m ? m.duration : null,
                text_new: m ? m.text_new : null,
                regen: m ? !!m.regen : null,
                at: m ? m.at : 'n/a',
                sheetGone: !document.querySelector('.cgm-sheet') });
        } catch (err) { return 'ERR ' + (err && err.stack || err.message); }
    })()`);
    console.log('tagged:', tagged);
    const T = tagged && tagged.startsWith('{') ? JSON.parse(tagged) : null;
    if (!T) check('段级打标链路可执行', false, String(tagged).slice(0, 300));
    else {
        check('保存后本段有 1 个角色', !!(T.chars && T.chars.length === 1 && T.chars[0] === '女主'), JSON.stringify(T.chars));
        check('F-18 落库带 start_seconds', typeof T.start === 'number', String(T.start));
        check('F-18 落库带 duration', typeof T.dur === 'number', String(T.dur));
        check('段级不带 at', T.at === undefined || T.at === null, String(T.at));
        check('替换台词已写入', T.text_new === '改好的台词', String(T.text_new));
        check('regen 已写入', T.regen === true);
        check('保存后弹层关闭', T.sheetGone === true);
    }

    /* ---- 列表角标出现 🎭 ---- */
    const badge = await q(`(function(){
        var cur = window.__av._S.cur;
        var cards = document.querySelectorAll('.av-item');
        if (cur < 0 || cur >= cards.length) return null;
        var b = cards[cur].querySelector('.av-b-char');
        return { found: !!b, text: b ? b.textContent : '' };
    })()`);
    check('列表本段出现角色角标', !!(badge && badge.found), JSON.stringify(badge));

    /* ---- F-05：本题材分割 → 段标签被清空 + 有提示 ---- */
    const split = await q(`(async function(){
        try {
            var L = window.__avLogic, AV = window.__av;
            var seg = AV._S.files[AV._S.cur].label;
            var before = L.segCharRef(AV._S.marks, seg);
            AV._markSplit();
            await new Promise(function(r){ setTimeout(r, 150); });
            var after = L.segCharRef(AV._S.marks, seg);
            return JSON.stringify({ seg: seg, hadLabel: !!before, afterLabel: !!after,
                splits: AV._S.marks.marks.filter(function(m){return m.type==='split'&&m.seg===seg;}).length });
        } catch (err) { return 'ERR ' + (err && err.message || err); }
    })()`);
    console.log('split:', split);
    const SP = split && split.startsWith('{') ? JSON.parse(split) : null;
    if (!SP) check('分割链路可执行', false, String(split));
    else {
        check('分割前本段有标签', SP.hadLabel === true);
        check('F-05 分割后标签被清空', SP.afterLabel === false, JSON.stringify(SP));
        check('分割点已写入', SP.splits >= 1, String(SP.splits));
    }

    /* ---- F-06：给两段打标，合并后段 → 后段标签丢、前段留 ---- */
    const merge = await q(`(async function(){
        try {
            var L = window.__avLogic, AV = window.__av;
            var f0 = AV._S.files[0], f1 = AV._S.files[1];
            L.upsertSegCharRef(AV._S.marks, f0.label, [{name:'前段角色'}], {start_seconds:19.983, duration:3.05});
            L.upsertSegCharRef(AV._S.marks, f1.label, [{name:'后段角色'}], {start_seconds:23.983, duration:3.05});
            AV._S.cur = 1;
            AV._toggleMerge();
            await new Promise(function(r){ setTimeout(r, 150); });
            return JSON.stringify({
                prev: !!L.segCharRef(AV._S.marks, f0.label),
                prevName: (L.segCharRef(AV._S.marks, f0.label)||{chars:[]}).chars.map(function(c){return c.name;}),
                cur: !!L.segCharRef(AV._S.marks, f1.label),
                mergeFlag: AV._S.marks.marks.some(function(m){return m.type==='merge_prev'&&m.seg===f1.label;})
            });
        } catch (err) { return 'ERR ' + (err && err.message || err); }
    })()`);
    console.log('merge:', merge);
    const MG = merge && merge.startsWith('{') ? JSON.parse(merge) : null;
    if (!MG) check('合并链路可执行', false, String(merge));
    else {
        check('F-06 后段标签被丢弃', MG.cur === false, JSON.stringify(MG));
        check('F-06 前段标签保留', MG.prev === true && MG.prevName[0] === '前段角色', JSON.stringify(MG.prevName));
        check('合并开关已置', MG.mergeFlag === true);
    }

    /* ---- F-18 全链：导出必须带 start_seconds，且 F-19 因此不再是 unknown ---- */
    const exp = await q(`(function(){
        try {
            var L = window.__avLogic, AV = window.__av;
            var out = L.buildExport(AV._S.meta, AV._S.marks, AV._S.files);
            var withAnchor = out.marks.filter(function(n){ return typeof n.start_seconds === 'number'; }).length;
            var total = out.marks.length;
            var sample = out.marks.filter(function(n){ return typeof n.start_seconds === 'number'; })[0] || {};
            return JSON.stringify({ total: total, withAnchor: withAnchor,
                sampleTarget: sample.target, sampleStart: sample.start_seconds, sampleDur: sample.duration });
        } catch (err) { return 'ERR ' + (err && err.stack || err.message); }
    })()`);
    console.log('export:', exp);
    const EX = exp && exp.startsWith('{') ? JSON.parse(exp) : null;
    if (!EX) check('导出可执行', false, String(exp));
    else {
        check('导出节点带锚点（F-18 落地）', EX.withAnchor > 0, JSON.stringify(EX));
        check('锚点值是 3 位小数起点秒', typeof EX.sampleStart === 'number', String(EX.sampleStart));
        check('target 是真文件名', /vocals$/.test(String(EX.sampleTarget)), String(EX.sampleTarget));
    }

    /* ---- F-19 联动：有锚点后，指纹不再 unknown ---- */
    const rebuild = await q(`(function(){
        try {
            var AV = window.__av;
            AV._checkRebuild();
            var h = AV.rebuildHint();
            return JSON.stringify(h);
        } catch (err) { return 'ERR ' + (err && err.message || err); }
    })()`);
    console.log('rebuild:', rebuild);
    const RB = rebuild && rebuild.startsWith('{') ? JSON.parse(rebuild) : null;
    check('F-18 到位后 F-19 不再 unknown', !!(RB && RB.unknown === false), String(rebuild));

    /* ---- 视频侧零回归：换成视频工程，多帧点按钮要回来 ---- */
    const videoOk = await q(`(async function(){
        try {
            var L = window.__avLogic, AV = window.__av;
            var proj = 'v78video';
            L.saveMeta({ name: proj, mode: 'video', fps: 25, folderName: 'clips' });
            L.saveMarks(proj, { version: 1, marks: [] });
            await AV.open(proj);
            for (var i = 0; i < 40; i++) { await new Promise(function(r){ setTimeout(r, 80); }); if (document.querySelector('.av-top-title')) break; }
            AV._S.files = L.buildFileList(['001.mp4','002.mp4'], 'video');
            AV.applyStageMode ? AV.applyStageMode() : null;
            await new Promise(function(r){ setTimeout(r, 150); });
            var btns = [].slice.call(document.querySelectorAll('.av-ovl-btn'));
            var multi = btns.filter(function (x) { return (x.textContent || '').indexOf('多帧') >= 0; })[0];
            var video = document.querySelector('.av-video');
            return JSON.stringify({ multiDisp: multi ? getComputedStyle(multi).display : null,
                videoDisp: video ? getComputedStyle(video).display : null,
                audioMode: document.querySelector('.av-page') ? document.querySelector('.av-page').classList.contains('av-audio-mode') : null });
        } catch (err) { return 'ERR ' + (err && err.stack || err.message); }
    })()`);
    console.log('video:', videoOk);
    const V = videoOk && videoOk.startsWith('{') ? JSON.parse(videoOk) : null;
    if (!V) check('视频工程可切换', false, String(videoOk).slice(0, 300));
    else {
        check('视频模式多帧点按钮可见', V.multiDisp !== 'none', String(V.multiDisp));
        check('视频模式视频层可见', V.videoDisp === 'block', String(V.videoDisp));
        check('视频模式无 av-audio-mode', V.audioMode === false, String(V.audioMode));
    }

} catch (ex) {
    console.log('ERR', ex && (ex.stack || ex.message));
    fail++;
} finally {
    try { ws && ws.close(); } catch { }
    try { srv.kill(); e.kill(); } catch { }
    console.log('v78-stage1-dom: ' + pass + '/' + (pass + fail) + (fail ? ' === FAIL ===' : ' === ALL PASS ==='));
    process.exit(fail ? 1 : 0);
}

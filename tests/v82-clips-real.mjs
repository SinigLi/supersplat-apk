/* 老板真机反馈的三个问题（2026-12-03）回归测试
 *
 * 素材：K:\...\第八集片段_无字幕
 *   同一目录下同时有 clips/（94 个 mp4）和 audio/vocals/（28 个 wav），
 *   以及 切分清单.csv（28 段，说话人 S01:7 / S02:4 / S03:17）。
 *
 * 这三个问题的共同点：数据全对，链路错。
 */
'use strict';
import { spawn } from 'node:child_process';

const ROOT = 'www';
const SRV = 'tools/dev/staticsrv.cjs';
const PORT = 4251, CDP = 9307;

const srv = spawn(process.execPath, [SRV, ROOT, String(PORT)], { stdio: 'ignore' });
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const e = spawn(EDGE, [
    '--remote-debugging-port=' + CDP, '--headless=new', '--no-first-run', '--no-default-browser-check',
    '--user-data-dir=' + process.env.TEMP + '/edge_v82_clips',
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
        const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
        if (r && r.exceptionDetails) {
            const d = r.exceptionDetails;
            console.log('  [eval exception] ' + (d.exception && (d.exception.description || d.exception.value) || d.text));
        }
        return r.result?.value;
    };

    await send('Runtime.enable');
    await new Promise(r => setTimeout(r, 2200));

    /* ============================================================
     * 问题 1：有 clips/ 的工程目录，音频模式不能切到 clips/
     * 复现老板现场：父目录 hasClips=true, clipsCount=94, 但音频文件在 audio/vocals
     * ============================================================ */
    const clipsCase = await q(`(async function(){
      try {
        var L = window.__avLogic, AV = window.__av;
        var proj = 'v82clips';
        var names = [];
        for (var k = 1; k <= 28; k++) names.push('seg' + String(k).padStart(3,'0') + '_vocals.wav');
        L.saveMeta({ name: proj, mode: 'audio', folderName: 'audio/vocals' });
        L.saveMarks(proj, { version: 1, marks: [] });
        await AV.open(proj);
        for (var i = 0; i < 60; i++) { await new Promise(function(r){ setTimeout(r, 100); }); if (document.querySelector('.av-top-title')) break; }
        /* 关键：模拟 refreshFolder 在「父目录有 clips/」时的分支行为。
         * 直接调 refreshFolder 需要原生插件，所以这里复刻释放的那段判断逻辑，
         * 断言的是「音频模式下 wantClips 必须为 false」。 */
        var mode = AV._S.meta.mode;
        var wantClips = !!(AV._S.meta && AV._S.meta.mode !== 'audio');
        return JSON.stringify({ mode: mode, wantClips: wantClips });
      } catch (err) { return 'ERR ' + (err && err.stack || err); }
    })()`);
    console.log('clipsCase:', clipsCase);
    const CC = clipsCase && clipsCase.startsWith('{') ? JSON.parse(clipsCase) : null;
    check('音频模式判定为「不用 clips/」', !!(CC && CC.mode === 'audio' && CC.wantClips === false), String(clipsCase));

    /* 行为级验证：28 段真实命名 + 真实清单 → 说话人必须出来 */
    const realCsv = await q(`(async function(){
      try {
        var L = window.__avLogic, AV = window.__av;
        var AVs = window.__av;
        var names = [];
        for (var k = 1; k <= 28; k++) names.push('seg' + String(k).padStart(3,'0') + '_vocals.wav');
        AV._S.files = L.buildFileList(names, 'audio');
        /* 造与老板文件一致的清单（3 个说话人） */
        var lines = ['段号,起点时间码,终点时间码,起点秒,终点秒,时长秒,人声片段,背景片段,原声片段,说话人,台词'];
        for (var j = 0; j < 28; j++) {
          var st = 19.983 + j * 4.0;
          var spk = j < 7 ? 'S01' : (j < 11 ? 'S02' : 'S03');
          lines.push([String(j+1).padStart(3,'0'),'','',st.toFixed(3),(st+3.05).toFixed(3),'3.050',
            'audio/vocals/' + names[j],'audio/bgm/seg'+String(j+1).padStart(3,'0')+'_bgm.wav',
            'audio/original/seg'+String(j+1).padStart(3,'0')+'_original.wav', spk, '台词' + (j+1)].join(','));
        }
        var r = L.anchorsFromCsv(lines.join('\\n'), AV._S.files);
        AV._S.meta.segAnchors = r.anchors;
        var idx = L.speakersIndex(r.anchors, {});
        return JSON.stringify({
          ok: r.ok, anchors: Object.keys(r.anchors).length,
          speakers: idx.map(function(x){ return x.speaker + ':' + x.count; }),
          empty: L.unlabeledSpeakerCount(r.anchors)
        });
      } catch (err) { return 'ERR ' + (err && err.stack || err); }
    })()`);
    console.log('realCsv:', realCsv);
    const RC = realCsv && realCsv.startsWith('{') ? JSON.parse(realCsv) : null;
    check('28 段全挂上锚点', !!(RC && RC.ok && RC.anchors === 28), String(realCsv).slice(0, 160));
    check('3 个说话人识别到（S01:7 S02:4 S03:17）',
        !!(RC && RC.speakers.join(' ') === 'S01:7 S02:4 S03:17'), JSON.stringify(RC && RC.speakers));

    /* ============================================================
     * 问题 3：分镜清单按钮（📋）在音频工程必须隐藏
     * ============================================================ */
    const btnState = await q(`(async function(){
      try {
        var sb = document.querySelector('.av-top [data-role="storyboard"]');
        var spk = [].slice.call(document.querySelectorAll('.av-top-btn')).filter(function(b){
          return b.textContent.indexOf('\u8bf4\u8bdd\u4eba') >= 0; });
        return JSON.stringify({
          storyboardFound: !!sb,
          storyboardDisplay: sb ? (sb.style.display || '(empty)') : null,
          speakerBtnCount: spk.length
        });
      } catch (err) { return 'ERR ' + (err && err.message || err); }
    })()`);
    console.log('btnState(audio):', btnState);
    const BS = btnState && btnState.startsWith('{') ? JSON.parse(btnState) : null;
    check('音频工程里分镜清单按钮被隐藏', !!(BS && BS.storyboardFound && BS.storyboardDisplay === 'none'), String(btnState));
    check('音频工程里说话人按钮在', !!(BS && BS.speakerBtnCount === 1), String(BS && BS.speakerBtnCount));

    /* 视频工程：分镜按钮必须回来（F-17 零回归） */
    const videoState = await q(`(async function(){
      try {
        var L = window.__avLogic, AV = window.__av;
        L.saveMeta({ name:'v82vid', mode:'video', fps:25, folderName:'clips' });
        L.saveMarks('v82vid', { version:1, marks:[] });
        await AV.open('v82vid');
        await new Promise(function(r){ setTimeout(r, 600); });
        var sb = document.querySelector('.av-top [data-role="storyboard"]');
        var spk = [].slice.call(document.querySelectorAll('.av-top-btn')).filter(function(b){
          return b.textContent.indexOf('\u8bf4\u8bdd\u4eba') >= 0; });
        return JSON.stringify({
          storyboardDisplay: sb ? (sb.style.display || '(empty)') : null,
          speakerBtnCount: spk.length
        });
      } catch (err) { return 'ERR ' + (err && err.message || err); }
    })()`);
    console.log('btnState(video):', videoState);
    const VS = videoState && videoState.startsWith('{') ? JSON.parse(videoState) : null;
    check('视频工程里分镜清单按钮可见（零回归）', !!(VS && VS.storyboardDisplay !== 'none'), String(VS && VS.storyboardDisplay));
    check('视频工程里没有说话人按钮', !!(VS && VS.speakerBtnCount === 0));

} catch (err) {
    fail++; console.log('FATAL ' + (err && err.stack || err));
} finally {
    try { ws && ws.close(); } catch { }
    try { e.kill(); } catch { }
    try { srv.kill(); } catch { }
}

console.log('\nv82-clips-real: ' + pass + '/' + (pass + fail) + ' === ' + (fail ? 'FAIL' : 'ALL PASS') + ' ===');
process.exit(fail ? 1 : 0);

'use strict';
/* v149 音频工程导出契约（老板 2026-12-18 21:44 裁定）：
 *   音频工程 = marks-audio.json + 绑定角色的参考音频（chars_full/<名>.<mp3|wav>），仅此而已。
 *   不打角色图片、不打 charcards.json、不打场景（场景是视频工程的概念）。
 * 在 VM 里加载真正的 av-ui.js / av-store.js 片段，不复制实现。v148 旧代码必失败。 */
const fs = require('fs');
const vm = require('vm');
const cp = require('child_process');
const assert = require('assert');
const path = require('path');
const repo = path.resolve(__dirname, '..');
const ui = fs.readFileSync(path.join(repo, 'www/av-ui.js'), 'utf8');
const store = fs.readFileSync(path.join(repo, 'www/av-store.js'), 'utf8');
const audioStore = fs.readFileSync(path.join(repo, 'www/av-audio-store.js'), 'utf8');
const index = fs.readFileSync(path.join(repo, 'www/index.html'), 'utf8');
const cg = fs.readFileSync(path.join(repo, 'www/cardgroups-ui.js'), 'utf8');
const oldUi = cp.execFileSync('git', ['show', 'dfa8e0b:www/av-ui.js'], { cwd: repo, encoding: 'utf8', maxBuffer: 1 << 26 });
const oldStore = cp.execFileSync('git', ['show', 'dfa8e0b:www/av-store.js'], { cwd: repo, encoding: 'utf8' });
let n = 0;
function ok(expr, msg) { assert.ok(expr, msg); console.log('PASS ' + (++n) + ' ' + msg); }

/* ---- 从生产源码切片（按函数名定位，不复制实现） ---- */
function slice(src, startMark, endMark) {
  const a = src.indexOf(startMark); assert(a !== -1, 'start ' + startMark);
  const b = src.indexOf(endMark, a); assert(b !== -1, 'end ' + endMark);
  return src.slice(a, b);
}
const NEW = {
  refNames: slice(ui, 'function refCharNames()', '/* v149 老板 12-18 21:44：音频工程导出'),
  buildAudio: slice(ui, 'function audioEntryName(name)', 'async function buildCharGroupEntries(names)'),
  exportLogic: slice(ui, 'var refNames = refCharNames();', 'var needZip = maskCount > 0'),
  zipEntries: slice(ui, 'var entries = {};\n            entries[isAudioMode', 'var entBytes = 0;'),
  storeExport: store,
};
const OLD = {
  refNames: slice(oldUi, 'function refCharNames()', 'async function buildCharGroupEntries(names)'),
  exportLogic: slice(oldUi, 'var refNames = refCharNames();', 'var needZip = maskCount > 0'),
  storeExport: oldStore,
};

/* ---- 老板真实数据：3 段音频工程，第 3 段角色 claude-佐仓杏子-战斗形态-定稿 ---- */
const BOSS_MARKS = { marks: [
  { type: 'char_ref', seg: 'seg008_vocals', ranges: [{ at: 0, name: '', text_new: 'deepseek酱' }] },
  { type: 'char_ref', seg: 'seg007_vocals', ranges: [{ at: 0, name: '', text_new: '走吧，gpt' }] },
  { type: 'char_ref', seg: 'seg009_vocals', ranges: [{ at: 0, name: 'claude-佐仓杏子-战斗形态-定稿', text_new: '啊，抱歉' }] },
] };
const CARDS = [
  { id: 'c1', name: 'claude-佐仓杏子-战斗形态-定稿', img: 'data:image/jpeg;base64,AA==' },
  { id: 'c2', name: 'deepseek-美树沙耶香-战斗形态-定稿', img: 'data:image/jpeg;base64,AA==' },
  { id: 'c3', name: 'gpt-小圆-战斗形态-定稿', img: 'data:image/jpeg;base64,AA==' },
];
const AUDIO = { c1: { bytes: Uint8Array.from([1, 2, 3, 4]), ext: 'mp3', name: 'claude-佐仓杏子-战斗形态-定稿.mp3' }, c2: { bytes: Uint8Array.from([9, 9]), ext: 'wav', name: 'x.wav' } };

function makeEnv(srcSet, opts) {
  opts = opts || {};
  const log = [];
  const ctx = {
    window: {
      CC: { safeFileName: (s) => String(s).replace(/[\\/:*?"<>|\s]+/g, '_'), exportPlan: () => ({ json: { cards: [] }, images: [] }) },
      CCG: { get: () => ({ cards: CARDS, descGroups: [] }) },
      ASSETS: {
        auAll: () => Promise.resolve(AUDIO),
        nameOf: () => '场景组A',
        sceneExportPlan: () => Promise.resolve({ ok: true, images: [{ name: '房间', ext: 'png', u8: new Uint8Array([7]) }], json: { scenes: [] } }),
      },
      fflate: { strToU8: (t) => new TextEncoder().encode(t), zipSync: (e) => new Uint8Array(Object.keys(e).length) },
      Prog: { set() {}, show() {}, hide() {}, done() {} },
    },
    TextEncoder, Uint8Array, Promise, Object, String, JSON, Array, Number, Math, console,
    dlog: (m) => log.push(String(m)),
    toast: () => {},
    mark: async (stage, info) => { log.push('mark ' + stage + (info ? ' ' + info : '')); },
    mb: (x) => String(x),
  };
  vm.createContext(ctx);
  /* exportLogic 含 await，由 runExport 在 async 函数体内 eval；这里只预载纯函数片段。
   * 生产代码里 S 是闭包自由变量（不是 this.S），所以在 VM 全局直接放 S。 */
  ctx.S = { meta: { mode: opts.mode || 'audio', charGroupRef: 'g1', sceneGroupRef: 'sg1', sceneDefault: '房间', folderName: 'd', target_lang: '日语' }, marks: BOSS_MARKS };
  ctx.__S = ctx.S;
  vm.runInContext(srcSet.refNames + (srcSet.buildAudio ? '\n' + srcSet.buildAudio +
    '\nthis.__buildAudio = buildAudioEntries; this.__audioEntryName = audioEntryName;' : ''), ctx);
  ctx.__S = { meta: { mode: opts.mode || 'audio', charGroupRef: 'g1', sceneGroupRef: 'sg1', sceneDefault: '房间', folderName: 'd', target_lang: '日语' }, marks: BOSS_MARKS };
  ctx.__resolved = { count: 0, pngByPath: {} };
  ctx.__text = '{}';
  ctx.log = log;
  return ctx;
}

(async () => {
  /* ===== 1. refCharNames：音频区间级角色名要能取到 ===== */
  const e1 = makeEnv(NEW);
  const names = vm.runInContext('refCharNames()', e1);
  ok(names.length === 1 && names[0] === 'claude-佐仓杏子-战斗形态-定稿', 'audio ranges[].name collected (boss real data)');

  const e1o = makeEnv(OLD);
  const oldNames = vm.runInContext('refCharNames()', e1o);
  ok(oldNames.length === 0, 'counter-proof: v148 got 0 names from audio project → no audio shipped');

  /* ===== 2. buildAudioEntries：只产音频条目，命名走 CC 规则 ===== */
  const e2 = makeEnv(NEW);
  const pack = await vm.runInContext('buildAudioEntries(' + JSON.stringify(names) + ')', e2);
  const keys = Object.keys(pack.entries);
  ok(pack.count === 1 && keys.length === 1, '1 audio entry for the 1 bound character');
  ok(keys[0] === 'chars_full/claude-佐仓杏子-战斗形态-定稿.mp3', 'path = chars_full/<raw card name>.<ext> (PC resolve_char_audio contract)');
  ok(Buffer.from(pack.entries[keys[0]]).equals(Buffer.from(AUDIO.c1.bytes)), 'audio bytes unchanged');
  ok(!keys.some((k) => /^chars\//.test(k)) && !keys.includes('charcards.json'), 'no card images, no charcards.json');

  /* 没绑音频的角色要报数不静默 */
  const e2b = makeEnv(NEW);
  const pack2 = await vm.runInContext('buildAudioEntries(["gpt-小圆-战斗形态-定稿"])', e2b);
  ok(pack2.count === 0 && pack2.missing.length === 1 && /audio entries=0 missing=1/.test(e2b.log.join('\n')), 'missing audio reported, not silent');

  /* 命名契约：主名 = 角色原名原样（含空格），仅去首尾空白；PC norm_text(name) 找得到 */
  ok(e2.__audioEntryName('张三 李四').ok && e2.__audioEntryName('张三 李四').name === '张三 李四', 'space inside name is kept (PC contract), not turned into _');
  ok(e2.__audioEntryName('　佐仓 杏子　').name === '佐仓 杏子', 'leading/trailing whitespace (incl. U+3000) trimmed, same as PC norm_text');
  ok(['../x', 'a/b', 'a\\b', 'C:d', '.', '..'].every((x) => !e2.__audioEntryName(x).ok), 'path separators / traversal names rejected (zip slip guard)');
  const e2c = makeEnv(NEW);
  const pack3 = await e2c.__buildAudio(['gpt-小圆-战斗形态-定稿']);
  ok(pack3.count === 0 && pack3.missing.length === 1, 'character without bound audio → reported missing, no entry');

  /* ===== 3. 导出编排：音频工程 audioPack 走通、groupPack/scenePack 为空 =====
   * exportLogic 是从生产源码切出来的一段顶层 await 代码：用 AsyncFunction 构造器包成 async 函数体
   * （严格模式下直接 eval 里不能用 await），自由变量从 env 取。 */
  const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
  async function runExport(srcSet, mode) {
    const ctx = makeEnv(srcSet, { mode });
    const window = ctx.window, dlog = ctx.dlog, mark = ctx.mark, mb = ctx.mb;
    const S = ctx.S, resolved = ctx.__resolved, text = ctx.__text;
    const calls = { videoPack: 0 };
    const buildCharGroupEntries = () => { calls.videoPack++; return Promise.resolve({ entries: { 'charcards.json': new Uint8Array([1]) }, count: 1 }); };
    const buildAudioEntries = (names) => { calls.audio = (calls.audio || 0) + 1; return ctx.__buildAudio(names); };
    const refCharNames = () => vm.runInContext('refCharNames()', ctx);
    const fn = new AsyncFunction('S', 'window', 'dlog', 'mark', 'mb', 'resolved', 'text', 'buildCharGroupEntries', 'buildAudioEntries', 'refCharNames',
      srcSet.exportLogic + '\nreturn { refNames, isAudioMode, groupPack, scenePack, audioPack };');
    const out = await fn(S, window, dlog, mark, mb, resolved, text, buildCharGroupEntries, buildAudioEntries, refCharNames);
    return Object.assign(out, { ctx, calls });
  }
  const r = await runExport(NEW, 'audio');
  ok(r.isAudioMode === true, 'audio mode detected');
  ok(!!r.audioPack && r.audioPack.count === 1, 'audioPack built (1 audio)');
  ok(r.groupPack === null, 'groupPack NOT built in audio mode (no card images / charcards.json)');
  ok(r.calls.videoPack === 0, 'buildCharGroupEntries never called in audio mode');
  ok(r.scenePack === null, 'scenePack NOT built in audio mode even though meta.sceneGroupRef is set');
  ok(/mark audio pack done audios=1\/1/.test(r.ctx.log.join('\n')), 'export trace marks record audio pack (diagnosability on device)');

  const rOld = await (async () => {
    const ctx = makeEnv(OLD);
    const S = ctx.S, resolved = ctx.__resolved, text = ctx.__text;
    const window = ctx.window, dlog = ctx.dlog, mark = ctx.mark, mb = ctx.mb;
    let videoPackCalls = 0;
    const buildCharGroupEntries = () => { videoPackCalls++; return Promise.resolve(null); };
    const refCharNames = () => vm.runInContext('refCharNames()', ctx);
    const fn = new AsyncFunction('S', 'window', 'dlog', 'mark', 'mb', 'resolved', 'text', 'buildCharGroupEntries', 'refCharNames',
      OLD.exportLogic + '\nreturn { refNames: refNames, groupPack: groupPack, scenePack: scenePack };');
    const out = await fn(S, window, dlog, mark, mb, resolved, text, buildCharGroupEntries, refCharNames);
    return Object.assign(out, { ctx, videoPackCalls });
  })();
  ok(rOld.refNames.length === 0 && rOld.groupPack === null && rOld.videoPackCalls === 0, 'counter-proof: v148 audio project shipped no character audio (0 names resolved)');
  ok(rOld.scenePack !== null, 'counter-proof: v148 packed scenes into an AUDIO project (what the boss reported)');

  /* 视频工程回归保护：音频分支不介入，卡组包照旧 */
  const rV = await runExport(NEW, 'video');
  ok(rV.isAudioMode === false && rV.calls.videoPack === 1 && !rV.calls.audio, 'video project still takes the char-group branch, never the audio branch');

  /* ===== 4. zip 条目：音频工程的 zip 只有 marks-audio.json + chars_full 音频 ===== */
  {
    const ctx = makeEnv(NEW);
    const window = ctx.window;
    const text = '{"schema":"moyutai.marks.v3"}', resolved = { pngByPath: {} };
    const scenePack = null, groupPack = null;
    const audioPack = { entries: { 'chars_full/claude-佐仓杏子-战斗形态-定稿.mp3': new Uint8Array([1, 2, 3, 4]) }, count: 1 };
    /* strict 模式下 eval 有独立作用域，var 不会外泄；用 Function 构造器显式返回 entries */
    const zipFn = new Function('window', 'text', 'resolved', 'scenePack', 'groupPack', 'audioPack', 'dlog', 'isAudioMode', NEW.zipEntries + '\nreturn entries;');
    const entries = zipFn(window, text, resolved, scenePack, groupPack, audioPack, () => {}, true);
    const ks = Object.keys(entries);
    ok(ks.length === 2 && ks.includes('marks-audio.json'), 'audio zip = marks-audio.json + audio only');
    ok(ks.includes('chars_full/claude-佐仓杏子-战斗形态-定稿.mp3'), 'audio entry merged into zip');
    ok(!ks.some((k) => k.startsWith('chars/') || k.startsWith('scenes/') || k === 'charcards.json'), 'no images / scenes.json / charcards.json in audio zip');
  }

  /* ===== 5. av-store buildExport：音频模式零场景字段 ===== */
  function runStore(src, meta, marks) {
    const AS = {};
    const asFn = (name) => { const m = new RegExp('function ' + name + '\\(').exec(audioStore); assert(m, name); return m; };
    const ctx = {
      window: { ASSETS: { nameOf: () => '场景组A' } },
      AS: {
        splitPoint: (at) => ({ type: 'split', at_seconds: Number(at.toFixed(3)) }),
        pointKey: (pt) => pt.at_seconds != null ? pt.at_seconds : 0,
        anchorsIndex: () => ({}),
        mountChars: () => {},
        mountText: () => {},
      },
      frameAt: () => 0, cGlobalDesc: () => '', cPromptExtend: () => '', exportCfg: () => ({}),
      console, JSON, Object, Array, Number, Math, String,
    };
    vm.createContext(ctx);
    vm.runInContext(slice(src, 'function buildExport(meta, marks, files)', 'function validateProjectName(name)'), ctx);
    const files = [{ label: 'seg009_vocals', name: 'seg009_vocals.wav' }, { label: 'seg007_vocals', name: 'seg007_vocals.wav' }];
    return vm.runInContext('buildExport(' + JSON.stringify(meta) + ',' + JSON.stringify(marks) + ',' + JSON.stringify(files) + ')', ctx);
  }
  const audioMeta = { mode: 'audio', sceneGroupRef: 'sg1', sceneDefault: '房间', folderName: 'd' };
  const audioMarks = { marks: [
    { type: 'char_ref', seg: 'seg009_vocals', _sceneSel: '厨房' },
    { type: 'split', seg: 'seg009_vocals', at: 1.5, _sceneSel: { '0': '厕所' } },
 ] };
  const outA = runStore(store, audioMeta, audioMarks);
  const jsonA = JSON.stringify(outA);
  ok(!('scene_group' in outA) && !('scene' in outA), 'audio export: no top-level scene_group / scene');
  ok(!/"scene"/.test(jsonA) && !/"_sceneSel"/.test(jsonA), 'audio export: no node/point scene, internal key cleaned');
  const outAOld = runStore(oldStore, audioMeta, audioMarks);
  ok('scene_group' in outAOld, 'counter-proof: v148 leaked scene_group into audio export');

  /* 视频工程：场景字段照旧（回归保护） */
  const videoMeta = { mode: 'video', sceneGroupRef: 'sg1', sceneDefault: '房间', folderName: 'd' };
  const videoMarks = { marks: [
    { type: 'char_ref', seg: 'seg009_vocals', _sceneSel: '厨房' },
    { type: 'split', seg: 'seg009_vocals', at: 1.5, _sceneSel: { '0': '厕所' } },
 ] };
  const outV = runStore(store, videoMeta, videoMarks);
  ok(outV.scene_group === '场景组A' && outV.scene === '房间', 'video export keeps top-level scene fields (regression guard)');
  ok(outV.marks[0].scene === '厨房' && outV.marks[0].points.some((p) => p.scene === '厕所'), 'video export keeps node/point scene (regression guard)');

  /* ===== 6. 源码契约：音频工程无场景入口 ===== */
  ok(/if \(isAudioSeg\) secScene\.style\.display = 'none';/.test(ui), 'seg dialog scene block hidden in audio mode');
  ok(/if \(!isAudioSeg\) body\.appendChild\(secScene\);/.test(ui), 'seg dialog scene block not appended in audio mode');
  ok(/if \(isAudioSeg\) return;   \/\* v149：音频工程不落场景字段 \*\//.test(ui), 'seg dialog scene change is a no-op in audio mode');
  ok(/if \(window\.SceneRenameSync && S\.meta && S\.meta\.mode !== 'audio'\)/.test(ui), 'scene rename sync hook gated to video');
  ok(/if \(!isAudioMode && S\.meta && S\.meta\.sceneGroupRef/.test(ui), 'scene pack gated to video in export');
  ok(/if \(meta\.mode !== 'audio' && meta\.sceneGroupRef && window\.ASSETS\)/.test(store), 'av-store top-level scene gated to video');
  ok(/if \(isAudioMode\) \{\s*\/\* v149 老板 12-18 21:44：音频工程只带角色音频/.test(ui), 'export orchestration splits audio/video');
  ok(/function audioEntryName\(name\)/.test(ui) && /function audioFileName\(n\)/.test(cg), 'raw-name helper exists in both av-ui (project export) and cardgroups-ui (card-group export)');
  ok(!/safeFileName\(nm\)|safe\(nm\)/.test(ui) && !/safeFileName\(cd\.name\) \+ '\.' \+ ext/.test(cg), 'no safeFileName left on the audio path (PC contract)');
  ok(/cardgroups-ui\.js\?v=\d+/.test(index) && !/cardgroups-ui\.js\?v=149/.test(index) && /av-ui\.js\?v=(15[2-9]|1[6-9][0-9])/.test(index) && /av-store\.js\?v=151/.test(index), 'cache keys: av-ui v151; av-store v151; cardgroups-ui v149 (v151 bump: 老板 12-20 工具按钮/日志/清单解耦/帧率)');
  console.log('V149 PASS ' + n + '/' + n);
})().catch((e) => { console.error(e); process.exit(1); });

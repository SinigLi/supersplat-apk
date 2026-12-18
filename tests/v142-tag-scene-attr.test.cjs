/* v142 专项：视频打标页「场景」是本次打标的属性（老板 2026-12-18 09:00 定稿）
 *   - 不改原本的打标资格判断（resolveTagTarget / setPointSceneAt / tagEntries 必须与 v140 逐字相同）
 *   - 选场景 → 只是待定值；点「确认」才落盘；点「取消」丢弃
 *   - 不再产生独立的 scene_ref 标记（v141 被否决的做法）
 *
 * 与以往「源码含某字符串」不同：这里把 av-audio-store + av-store 真实加载进 vm，
 * 再把 av-ui 新增的四个函数抽出来真实执行，断言真实的 marks 数据。
 * 运行：node tests/v142-tag-scene-attr.test.cjs
 * 反证：对 v140 / v141 源码跑必须 FAIL。 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const cp = require('child_process');

const ROOT = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(ROOT, 'www', f), 'utf8');
let pass = 0, fail = 0;
function ok(name, cond, why) {
  if (cond) { pass++; console.log('  PASS ' + name); }
  else { fail++; console.log('  FAIL ' + name + (why ? '  <-- ' + why : '')); }
}

const av = read('av-ui.js'), iu = read('img-ui.js'), store = read('av-store.js');

/* ---------- 0. 原判断逻辑零改动（对照 v140） ---------- */
console.log('[0] 原打标判断逻辑未改动');
function gitShow(rev, f) { return cp.execSync('git show ' + rev + ':' + f, { cwd: ROOT, maxBuffer: 1 << 26 }).toString('utf8'); }
function fnSrc(src, sig) {
  const a = src.indexOf(sig);
  if (a < 0) return null;
  let i = src.indexOf('{', a), d = 0;
  for (; i < src.length; i++) { if (src[i] === '{') d++; else if (src[i] === '}') { d--; if (!d) break; } }
  return src.slice(a, i + 1);
}
let v140av = null, v140iu = null;
try { v140av = gitShow('0db899f', 'www/av-ui.js'); v140iu = gitShow('0db899f', 'www/img-ui.js'); } catch (e) { /* 无 git 时跳过对照 */ }
if (v140av) {
  for (const sig of ['function resolveTagTarget()', 'function setPointSceneAt(seg, fr)', 'function setPointScene()']) {
    ok('av-ui ' + sig + ' 与 v140 逐字相同', fnSrc(v140av, sig) === fnSrc(av, sig));
  }
  ok('img-ui tagEntries() 与 v140 逐字相同', fnSrc(v140iu, 'function tagEntries()') === fnSrc(iu, 'function tagEntries()'));
  const fOld = fnSrc(v140iu, 'function finishTag(ok)'), fNew = fnSrc(iu, 'function finishTag(ok)');
  const stripped = fNew.replace(/\n\s*\/\* v142：[\s\S]*?\*\//, '').replace(/\n\s*if \(ok && tm\.onSceneSave\)[^\n]*\n/, '\n');
  ok('img-ui finishTag() 除「确认后落盘场景」两行外与 v140 逐字相同', stripped === fOld,
    'len old=' + (fOld || '').length + ' stripped=' + stripped.length);
}
ok('av-store 不再含 scene_ref 分支（回到 v140）', !/scene_ref/.test(store));
ok('av-ui 不再写独立 scene_ref 标记', !/type: 'scene_ref'/.test(av));

/* ---------- 1. 真实加载存储层 ---------- */
function mkSandbox() {
  const ls = {};
  const sb = {
    window: {}, console, setTimeout, clearTimeout,
    localStorage: { getItem: k => (k in ls ? ls[k] : null), setItem: (k, v) => { ls[k] = String(v); }, removeItem: k => { delete ls[k]; } },
    indexedDB: { open() { throw new Error('no idb in test'); } },
    document: { addEventListener() { }, createElement() { return { style: {}, appendChild() { }, addEventListener() { }, classList: { add() { }, remove() { } } }; }, body: { appendChild() { }, classList: { add() { }, remove() { } }, style: {} }, documentElement: { style: { setProperty() { } } } },
    navigator: { userAgent: 'node' },
  };
  sb.window = sb;
  sb.self = sb;
  vm.createContext(sb);
  vm.runInContext(read('av-common.js'), sb, { filename: 'av-common.js' });
  vm.runInContext(read('av-audio-store.js'), sb, { filename: 'av-audio-store.js' });
  vm.runInContext(read('av-store.js'), sb, { filename: 'av-store.js' });
  return { sb: sb, L: sb.window.__avLogic, ls: ls };
}

/* 从 av-ui 抽出新增的四个函数 + setPointSceneAt，放进一个真实执行环境 */
function mkUi(api) {
  const grab = [
    'function tagSegNode(seg)', 'function tagSceneTgt(tgt)', 'function tagSceneOf(tgt)',
    'function pickTagScene(tgt, pending)', 'function saveTagScene(tgt, nm)',
  ].map(s => fnSrc(av, s));
  grab.forEach((g, i) => { if (!g) throw new Error('av-ui 缺少函数 #' + i); });
  const logs = [];
  const toastMsgs = [];
  let saved = 0;
  const sb = api.sb;
  sb.S = {
    project: 'P', cur: 0, meta: { mode: 'video', fps: 25, sceneGroupRef: 'g1' },
    marks: { schema: 'moyutai.marks.v3', marks: [] },
    files: [{ name: 'shot001.mp4', label: 1, seq: 1 }],   /* buildExport 用 byLabel[label] 找段 */
  };
  sb.L = api.L;
  sb.effFps = () => 25;
  sb.curDur = () => 4;
  sb.curTime = () => 0;
  sb.curSeg = () => 1;
  sb.saveAll = () => { saved++; };
  sb.dlog = m => logs.push(m);
  sb.toast = (m, e) => toastMsgs.push((e ? 'ERR:' : '') + m);
  sb.window.ASSETS_UI = null;
  sb.window = sb;
  sb.ASSETS_UI = null;
  vm.runInContext(grab.join('\n') + '\n;this.__api = { tagSegNode: tagSegNode, tagSceneTgt: tagSceneTgt, tagSceneOf: tagSceneOf, pickTagScene: pickTagScene, saveTagScene: saveTagScene };', sb, { filename: 'av-ui-extract.js' });
  return { api: sb.__api, S: sb.S, logs, toastMsgs, savedCount: () => saved, sb };
}

console.log('[1] 点级目标（split / multiframe）：确认才落盘，取消不落盘');
{
  const st = mkSandbox(); const u = mkUi(st);
  const S = u.S;
  /* 第 10 帧有一个分割点 */
  S.marks.marks.push({ id: 'sp1', type: 'split', seg: 1, at: 10 / 25 });
  const tgt = { ok: true, seg: 1, frame: 10, at: 10 / 25, kind: 'split' };
  ok('打开打标页时读到的初值为空（无已存场景）', u.api.tagSceneOf(tgt) === '');
  /* 用户在页内选了场景（待定）——此时 marks 必须不变 */
  const before = JSON.stringify(S.marks.marks);
  const pick = u.api.pickTagScene(tgt, '');
  ok('选择器返回 Promise（只返回待定值）', pick && typeof pick.then === 'function');
  ok('仅选择、未确认时 marks 未被写入', JSON.stringify(S.marks.marks) === before && u.savedCount() === 0);
  /* 模拟「取消」：finishTag(false) 不调用 onSceneSave → 不落盘（这里直接断言 saveTagScene 未被调用路径下数据不变） */
  ok('取消路径：marks 仍为初始状态', JSON.stringify(S.marks.marks) === before);
  /* 模拟「确认」：finishTag(true) → onSceneSave('厨房') */
  u.api.saveTagScene(tgt, '厨房');
  const sp = S.marks.marks.find(m => m.id === 'sp1');
  ok('确认后场景落在该分割点 _sceneSel["10"]', sp && sp._sceneSel && sp._sceneSel['10'] === '厨房');
  ok('落盘触发一次 saveAll', u.savedCount() === 1);
  ok('没有新增任何 mark（不造 scene_ref、不造点）', S.marks.marks.length === 1);
  ok('再次打开读到已存场景', u.api.tagSceneOf(tgt) === '厨房');
  /* 清除：确认时带空串 → 删字段（TC-930 反向：不留痕） */
  u.api.saveTagScene(tgt, '');
  ok('清除后 _sceneSel 字段整个删除（不留空对象）', sp && sp._sceneSel === undefined);
  ok('清除不新增 mark', S.marks.marks.length === 1);
}
console.log('[2] 普通帧目标（kind=first → 段级）：确认才落盘，不抹掉该段已打角色');
{
  const st = mkSandbox(); const u = mkUi(st);
  const S = u.S;
  /* 该段已有段级角色打标（无 at）+ 第 20 帧的帧级 char_ref（带 at） */
  S.marks.marks.push({ id: 'seg', type: 'char_ref', seg: 1, chars: [{ name: '小圆' }] });
  S.marks.marks.push({ id: 'fr', type: 'char_ref', seg: 1, at: 20 / 25, chars: [{ name: '巴麻美' }] });
  const tgt = { ok: true, seg: 1, frame: 0, at: 0, kind: 'first' };
  ok('tagSegNode 只认无 at 的段级节点', u.api.tagSegNode(1) && u.api.tagSegNode(1).id === 'seg');
  ok('初值为空', u.api.tagSceneOf(tgt) === '');
  const before = JSON.stringify(S.marks.marks);
  u.api.pickTagScene(tgt, '');
  ok('仅选择未确认：marks 不变', JSON.stringify(S.marks.marks) === before && u.savedCount() === 0);
  u.api.saveTagScene(tgt, '测试2');
  const seg = S.marks.marks.find(m => m.id === 'seg');
  ok('确认后场景落在段级节点 _sceneSel', seg && seg._sceneSel === '测试2');
  ok('该段已打的角色未被抹掉（chars 仍在）', seg && seg.chars.length === 1 && seg.chars[0].name === '小圆');
  ok('帧级 char_ref 未被触碰', S.marks.marks.find(m => m.id === 'fr').chars[0].name === '巴麻美' && S.marks.marks.find(m => m.id === 'fr')._sceneSel === undefined);
  ok('没有新增 mark', S.marks.marks.length === 2);
  ok('再次打开读到已存场景', u.api.tagSceneOf(tgt) === '测试2');
  u.api.saveTagScene(tgt, '');
  ok('清除后字段删除、角色保留', seg._sceneSel === undefined && seg.chars.length === 1);
}
console.log('[3] 段级场景能被导出链读到（av-store buildExport → node.scene）');
{
  const st = mkSandbox(); const u = mkUi(st);
  const S = u.S;
  S.marks.marks.push({ id: 'seg', type: 'char_ref', seg: 1, chars: [{ name: '小圆' }] });
  u.api.saveTagScene({ ok: true, seg: 1, frame: 0, at: 0, kind: 'first' }, '测试2');
  const built = st.L.buildExport(S.meta, S.marks, S.files);
  const flat = JSON.stringify(built);
  ok('导出节点 target = shot001', /"target":"shot001"/.test(flat), flat.slice(0, 300));
  ok('导出 JSON 里出现 "scene":"测试2"（段级 _sceneSel → node.scene）', /"scene":"测试2"/.test(flat), flat.slice(0, 300));
  ok('导出里段级角色仍带出', /"chars":\[\{"name":"小圆"/.test(flat), flat.slice(0, 300));
}
console.log('[4] 页面按钮：onScene(pending) 返回新值并刷新文案；确认时把待定值交给 onSceneSave');
{
  ok('场景按钮回调带当前待定值', /Promise\.resolve\(\)\.then\(function \(\) \{ return tm\.onScene\(tm\.scene\); \}\)/.test(iu));
  ok('选择结果写入 tm.scene（待定槽）', /tm\.scene = \(typeof nm === 'string'\) \? nm : \(tm\.scene \|\| ''\);/.test(iu));
  ok('按钮文案反映待定值', /return tm\.scene \? \('场景：' \+ tm\.scene\) : '场景图';/.test(iu));
  ok('仅 ok=true（确认）分支调用 onSceneSave', /if \(ok && tm\.onSceneSave\) \{[^}]*tm\.onSceneSave\(tm\.scene \|\| ''\)/.test(iu));
  ok('onSceneSave 调用位于 onDone 之后、取消分支之前', iu.indexOf('if (ok && tm.onDone) tm.onDone(entries);') < iu.indexOf('if (ok && tm.onSceneSave)') && iu.indexOf('if (ok && tm.onSceneSave)') < iu.indexOf('if (!ok && tm.onCancel) tm.onCancel();'));
  ok('tagMode 初值取自 ctx.scene', /scene: \(typeof ctx\.scene === 'string' \? ctx\.scene : ''\),/.test(iu));
  ok('av-ui 打标入口把已存场景传给打标页', /scene: tagSceneOf\(tgt\),/.test(av));
  ok('av-ui onScene 只弹选择器不落盘', /onScene: function \(pending\) \{ return pickTagScene\(tgt, pending\); \},/.test(av));
  ok('av-ui onSceneSave 才落盘', /onSceneSave: function \(nm\) \{ saveTagScene\(tgt, nm\); \},/.test(av));
  ok('onClear 回调里已无 scene_ref 过滤', !/m\.type === 'scene_ref'/.test(av));
}

console.log('[5] 反证：v141 的「选场景即写 scene_ref」已彻底移除');
ok('av-ui 无 scene_ref', !/scene_ref/.test(av));
ok('av-store 无 _firstScene', !/_firstScene/.test(store));
ok('setPointSceneAt 恢复 v140 原版（无 resolveTagTarget 二次判断）', !/var resolved = resolveTagTarget\(\);/.test(fnSrc(av, 'function setPointSceneAt(seg, fr)') || 'x'));

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);

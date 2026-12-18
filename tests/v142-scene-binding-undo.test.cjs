/* v142 专项：3D 工程场景绑定接入引擎撤销/重做（老板 2026-12-18）
 * 引擎历史（index.js class BB）语义：
 *   edit.add(op, alreadyDone) → 命令队列 → push + _redo（alreadyDone 时不重放 do）
 *   edit.undo / edit.redo        → 命令队列 → op.undo() / op.do()
 * 这里照 BB 的真实实现复刻一个最小等价队列，把 projects-ui 的
 * readBinding / bindingOpWrite / makeBindingOp 抽出来真实执行。
 * 运行：node tests/v142-scene-binding-undo.test.cjs */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(ROOT, 'www', f), 'utf8');
let pass = 0, fail = 0;
function ok(name, cond, why) {
  if (cond) { pass++; console.log('  PASS ' + name); }
  else { fail++; console.log('  FAIL ' + name + (why ? '  <-- ' + why : '')); }
}
function fnSrc(src, sig) {
  const a = src.indexOf(sig); if (a < 0) return null;
  let i = src.indexOf('{', a), d = 0;
  for (; i < src.length; i++) { if (src[i] === '{') d++; else if (src[i] === '}') { d--; if (!d) break; } }
  return src.slice(a, i + 1);
}
const pui = read('projects-ui.js');

/* ---------- 真实加载三个函数 ---------- */
const ls = {};
const sb = {
  console, setTimeout, clearTimeout,
  localStorage: { getItem: k => (k in ls ? ls[k] : null), setItem: (k, v) => { ls[k] = String(v); }, removeItem: k => { delete ls[k]; } },
};
sb.window = sb; vm.createContext(sb);
const code = ['function readBinding()', 'function bindingOpWrite(key, b)', 'function makeBindingOp(project, key, before, after, refresh)'].map(s => fnSrc(pui, s));
code.forEach((c, i) => { if (!c) throw new Error('projects-ui 缺少函数 #' + i); });
sb.currentProject = 'demo3d';
vm.runInContext(code.join('\n') + '\n;this.__api = { readBinding: readBinding, bindingOpWrite: bindingOpWrite, makeBindingOp: makeBindingOp };', sb, { filename: 'projects-ui-extract.js' });
const api = sb.__api;

/* ---------- 等价于 BB 的最小命令队列（异步串行） ---------- */
function mkHistory() {
  const h = { history: [], cursor: 0, q: Promise.resolve() };
  h.enqueue = fn => (h.q = h.q.then(fn, fn));
  h.add = (op, done = false) => h.enqueue(async () => { while (h.cursor < h.history.length) h.history.pop(); h.history.push(op); if (!done) await op.do(); h.cursor++; });
  h.undo = () => h.enqueue(async () => { if (h.cursor > 0) { await h.history[h.cursor - 1].undo(); h.cursor--; } });
  h.redo = () => h.enqueue(async () => { if (h.cursor < h.history.length) { await h.history[h.cursor].do(); h.cursor++; } });
  return h;
}
const KEY = 'moyutai-scene-sg-demo3d';
const flush = () => new Promise(r => setTimeout(r, 20));

(async () => {
  console.log('[1] 命令对象：do 写 after、undo 写 before；清空 = 删键');
  {
    let refreshed = 0;
    const op = api.makeBindingOp('demo3d', KEY, { g: '', d: '' }, { g: 'g1', d: '厨房' }, () => { refreshed++; });
    await op.do();
    ok('do 后组与默认图都落盘', ls[KEY] === 'g1' && ls[KEY + '-def'] === '厨房');
    ok('do 触发一次刷新', refreshed === 1);
    await op.undo();
    ok('undo 后两个键都被删除（不留空串）', !(KEY in ls) && !((KEY + '-def') in ls));
    ok('undo 也触发刷新', refreshed === 2);
    await op.do();
    ok('重做恢复', ls[KEY] === 'g1' && ls[KEY + '-def'] === '厨房');
  }
  console.log('[2] 换工程后撤销不误伤别的工程');
  {
    ls['moyutai-scene-sg-other'] = 'gX';
    sb.currentProject = 'other';
    const op = api.makeBindingOp('demo3d', KEY, { g: '', d: '' }, { g: 'g1', d: '' });
    await op.undo();
    ok('工程不匹配时 undo 不动任何键', ls['moyutai-scene-sg-other'] === 'gX');
    sb.currentProject = 'demo3d';
  }
  console.log('[3] 真实队列语义：选组 → 选图 → 撤销 ×2 → 重做');
  {
    delete ls[KEY]; delete ls[KEY + '-def'];
    const h = mkHistory();
    /* 模拟 pushBinding：先同步落盘，再 edit.add(op, true)（已执行不重放） */
    const push = (next) => {
      const prev = api.readBinding();
      if (prev.g === next.g && prev.d === next.d) return;
      const op = api.makeBindingOp('demo3d', KEY, prev, next);
      api.bindingOpWrite(KEY, next);       // 同步落盘
      h.add(op, true);                      // 队列：已 do
    };
    push({ g: 'g1', d: '' }); await flush();
    ok('选组后立即（同步）生效', api.readBinding().g === 'g1' && api.readBinding().d === '');
    push({ g: 'g1', d: '厨房' }); await flush();
    ok('选图后立即生效', api.readBinding().g === 'g1' && api.readBinding().d === '厨房');
    ok('历史栈两条', h.cursor === 2 && h.history.length === 2);
    h.undo(); await flush();
    ok('撤销一次：默认图没了，组还在', api.readBinding().g === 'g1' && api.readBinding().d === '');
    h.undo(); await flush();
    ok('撤销两次：回到未绑定', api.readBinding().g === '' && api.readBinding().d === '' && !(KEY in ls));
    h.redo(); await flush();
    ok('重做一次：组回来', api.readBinding().g === 'g1' && api.readBinding().d === '');
    h.redo(); await flush();
    ok('重做两次：默认图回来', api.readBinding().g === 'g1' && api.readBinding().d === '厨房');
    /* 撤销后再做新选择 → 重做分支被丢弃（与引擎一致） */
    h.undo(); await flush();
    push({ g: 'g2', d: '' }); await flush();
    h.redo(); await flush();
    ok('撤销后新选择会丢弃旧的重做分支', api.readBinding().g === 'g2' && api.readBinding().d === '' && h.history.length === 2);
  }
  console.log('[4] 源码接线');
  const bar = pui.slice(pui.indexOf('function openScenePickerBar()'), pui.indexOf('function openGroupPickerBar()'));
  ok('换组走 pushBinding 且默认图清空（v140 规则保留）', /pushBinding\(\{ g: group\.value, d: '' \}\);/.test(bar));
  ok('选图走 pushBinding', /pushBinding\(\{ g: group\.value, d: nm \}\);/.test(bar));
  ok('直接写 localStorage 的旧路径已移除', !/localStorage\.setItem\(key, group\.value\)/.test(bar) && !/localStorage\.setItem\(key \+ '-def', image\.value\)/.test(bar));
  ok('同步落盘后以「已执行」入队', /bindingOpWrite\(key, next\);\s*ev\.fire\('edit\.add', op, true\);/.test(bar));
  ok('无引擎总线时退化为直接执行', /op\.do\(\);/.test(bar));
  ok('下拉显示值以当前绑定（可被撤销改写）为准', /var saved = readBinding\(\)\.d \|\| '';/.test(bar));
  ok('撤销/重做后刷新下拉（refresh 传入命令对象）', /makeBindingOp\(project, key, prev, next, refreshBinding\)/.test(bar));
  ok('导出仍从同一键读取（未改读取路径）', /localStorage\.getItem\('moyutai-scene-sg-' \+ currentProject\)/.test(pui));

  console.log('');
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });

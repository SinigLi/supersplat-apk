/* v94 区间模型单测：不依赖 UI，直接跑 av-audio-store.js 的逻辑导出。
 * 用最小 DOM 桩（localStorage），因为该模块是 IIFE 挂 window。
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const WWW = path.resolve(__dirname, '..', 'www');

function makeCtx() {
  const store = {};
  const ctx = {
    window: {},
    console,
    localStorage: {
      getItem: k => (k in store ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); },
      removeItem: k => { delete store[k]; },
    },
    Date, Math, JSON, Number, Object, Array, String, isFinite, parseFloat, parseInt, Error,
    setTimeout, Promise,
  };
  ctx.window = ctx;
  ctx.window.localStorage = ctx.localStorage;
  return vm.createContext(ctx);
}

function loadAudioStore() {
  const ctx = makeCtx();
  const src = fs.readFileSync(path.join(WWW, 'av-audio-store.js'), 'utf8');
  vm.runInContext(src, ctx, { filename: 'av-audio-store.js' });
  const AS = ctx.window.__avAudioStore;
  if (!AS) throw new Error('__avAudioStore 未挂载');
  return AS;
}

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra ? ' :: ' + JSON.stringify(extra) : '')); }
}
function eq(name, a, b) { ok(name, JSON.stringify(a) === JSON.stringify(b), { got: a, want: b }); }

const AS = loadAudioStore();
const mk = () => ({ marks: [] });
const CARD = { cardId: 'c1', name: '张三', global_desc: 'g', prompt_extend: 'p' };
const CARD2 = { cardId: 'c2', name: '李四', global_desc: 'g2', prompt_extend: 'p2' };

console.log('\n[1] 无分割点 = 一个区间');
{
  const m = mk();
  eq('segRanges 单区间', AS.segRanges(m, 'seg001', 10).map(r => r.at), [0]);
  ok('段无角色 = false', AS.segHasChar(m, 'seg001', 10) === false);
  AS.setRangeChar(m, 'seg001', 0, CARD, { start_seconds: 0, duration: 10 });
  ok('段有角色 = true', AS.segHasChar(m, 'seg001', 10) === true);
  eq('只有一个区间条目', AS.segRangeList(m, 'seg001', 10).length, 1);
}

console.log('\n[2] 一段只能有一个角色（无分割点时再选别人 = 覆盖）');
{
  const m = mk();
  AS.setRangeChar(m, 'seg001', 0, CARD, { start_seconds: 0, duration: 10 });
  AS.setRangeChar(m, 'seg001', 0, CARD2, { start_seconds: 0, duration: 10 });
  const list = AS.segRangeList(m, 'seg001', 10);
  eq('区间数仍为 1', list.length, 1);
  eq('角色被覆盖成李四', list[0].name, '李四');
}

console.log('\n[3] 有分割点 = 两个区间，各自一个角色');
{
  const m = mk();
  m.marks.push({ id: 's1', type: 'split', seg: 'seg001', at: 4 });
  eq('切成两个区间', AS.segRanges(m, 'seg001', 10).map(r => r.at), [0, 4]);
  AS.setRangeChar(m, 'seg001', 0, CARD, { start_seconds: 0, duration: 10 });
  AS.setRangeChar(m, 'seg001', 4, CARD2, { start_seconds: 0, duration: 10 });
  const list = AS.segRangeList(m, 'seg001', 10);
  eq('两个区间两人', list.map(r => r.name), ['张三', '李四']);
  eq('仍只有一条 char_ref', m.marks.filter(x => x.type === 'char_ref').length, 1);
  eq('区间起点正确', list.map(r => r.at), [0, 4]);
}

console.log('\n[4] rangeAt：光标落在哪个区间');
{
  const m = mk();
  m.marks.push({ id: 's1', type: 'split', seg: 'seg001', at: 4 });
  const rgs = AS.segRanges(m, 'seg001', 10).map(r => ({ at: r.at }));
  eq('t=1 → 0s 区间', AS.rangeAt(rgs, 1).at, 0);
  eq('t=5 → 4s 区间', AS.rangeAt(rgs, 5).at, 4);
  eq('t=9.99 → 4s 区间', AS.rangeAt(rgs, 9.99).at, 4);
}

console.log('\n[5] 导出：每区间一个 chars 条目');
{
  const m = mk();
  m.marks.push({ id: 's1', type: 'split', seg: 'seg001', at: 4 });
  AS.setRangeChar(m, 'seg001', 0, CARD, { start_seconds: 0, duration: 10 });
  AS.setRangeChar(m, 'seg001', 4, CARD2, { start_seconds: 0, duration: 10 });
  const refs = m.marks.filter(x => x.type === 'char_ref');
  const node = { target: 'seg001' };
  AS.mountChars(node, refs);
  eq('导出两个角色', node.chars.map(c => c.name), ['张三', '李四']);
  ok('段首条目不带 at_seconds', node.chars[0].at_seconds === undefined);
  eq('第二段带 at_seconds=4', node.chars[1].at_seconds, 4);
}

console.log('\n[6] merge_prev 段导出无 chars');
{
  const m = mk();
  AS.setRangeChar(m, 'seg002', 0, CARD, { start_seconds: 10, duration: 5 });
  const refs = m.marks.filter(x => x.type === 'char_ref');
  const node = { target: 'seg002', merge_prev: true };
  AS.mountChars(node, refs);
  ok('merge_prev 不导出角色', node.chars === undefined);
}

console.log('\n[7] 删掉切点后 prune 清理过期区间');
{
  const m = mk();
  m.marks.push({ id: 's1', type: 'split', seg: 'seg001', at: 4 });
  AS.setRangeChar(m, 'seg001', 0, CARD, { start_seconds: 0, duration: 10 });
  AS.setRangeChar(m, 'seg001', 4, CARD2, { start_seconds: 0, duration: 10 });
  eq('清理前 2 个区间', AS.segRangeList(m, 'seg001', 10).length, 2);
  m.marks = m.marks.filter(x => x.type !== 'split');
  const r = AS.pruneRanges(m, 'seg001', 10);
  eq('清理掉 1 个', r.dropped, 1);
  eq('剩段首那个', AS.segRangeList(m, 'seg001', 10).map(x => x.name), ['张三']);
}

console.log('\n[8] 清空：setRangeChar(null) 删掉该区间');
{
  const m = mk();
  m.marks.push({ id: 's1', type: 'split', seg: 'seg001', at: 4 });
  AS.setRangeChar(m, 'seg001', 0, CARD, { start_seconds: 0, duration: 10 });
  AS.setRangeChar(m, 'seg001', 4, CARD2, { start_seconds: 0, duration: 10 });
  AS.setRangeChar(m, 'seg001', 4, null, { start_seconds: 0, duration: 10 });
  eq('只剩张三', AS.segRangeList(m, 'seg001', 10).map(x => x.name), ['张三']);
  AS.setRangeChar(m, 'seg001', 0, null, { start_seconds: 0, duration: 10 });
  eq('char_ref 整条移除', m.marks.filter(x => x.type === 'char_ref').length, 0);
}

console.log('\n[9] 旧数据 chars[] 兼容读取');
{
  const m = mk();
  m.marks.push({ id: 'old', type: 'char_ref', seg: 'seg001', start_seconds: 0, chars: [CARD] });
  eq('旧 chars 折算成一个区间', AS.segRangeList(m, 'seg001', 10).map(x => x.name), ['张三']);
  const node = { target: 'seg001' };
  AS.mountChars(node, m.marks.filter(x => x.type === 'char_ref'));
  eq('旧数据导出不变', node.chars.map(c => c.name), ['张三']);
}

console.log('\n[10] split 统计（F-05 提示用）');
{
  const m = mk();
  m.marks.push({ id: 's1', type: 'split', seg: 'seg001', at: 4 });
  AS.setRangeChar(m, 'seg001', 0, CARD, { start_seconds: 0, duration: 10 });
  AS.setRangeChar(m, 'seg001', 4, CARD2, { start_seconds: 0, duration: 10 });
  const cleared = AS.clearLabelsOnSplit(m, 'seg001');
  eq('清掉 2 个区间', cleared.chars, 2);
  eq('清完无 char_ref', m.marks.filter(x => x.type === 'char_ref').length, 0);
}

console.log('\n结果: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);

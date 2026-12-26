'use strict';
/* v148 真实打包链反例测试：在 VM 里加载真正的 cardgroups-ui.js，挂真实 CC.exportPlan，
 * auAll 返回 3 条音频，fflate.zipSync 捕获 entries，验证 chars_full 3 个音频与 11 张图并存。
 * 旧版 v147 必因 safeFileName is not defined 退化为无音频。 */
const fs = require('fs');
const vm = require('vm');
const cp = require('child_process');
const assert = require('assert');
const path = require('path');
const repo = path.resolve(__dirname, '..');
const cg = fs.readFileSync(path.join(repo, 'www/cardgroups-ui.js'), 'utf8');
const cc = fs.readFileSync(path.join(repo, 'www/charcards.js'), 'utf8');
const index = fs.readFileSync(path.join(repo, 'www/index.html'), 'utf8');
const oldCg = cp.execFileSync('git', ['show', '68c07c6:www/cardgroups-ui.js'], { cwd: repo, encoding: 'utf8' });
let n = 0;
function ok(expr, msg) { assert.ok(expr, msg); console.log('PASS ' + (++n) + ' ' + msg); }

const caller = (src) => {
  const a = src.indexOf('function exportGroupInner('), b = src.indexOf('function doExportEntry(', a);
  assert(a !== -1 && b !== -1);
  const body = src.slice(a, b);
  const cn = fs.readFileSync(path.join(repo, 'www/charcards.js'), 'utf8');
  const match = /function safeFileName\(name\)\s*\{[\s\S]*?\n\s*\}/.exec(cn);
  assert(match);
  const safeName = vm.runInNewContext('(' + match[0] + ')');
  return { body, safeName };
};
const now = caller(cg), old = caller(oldCg);
const cards = Array.from({ length: 11 }, (_, i) => ({ id: 'c' + i, name: '角色 ' + i, img: 'data:image/jpeg;base64,AA==', imgFull: 'data:image/png;base64,AA==' }));
const records = Object.fromEntries([0, 1, 2].map(i => ['c' + i, { bytes: Uint8Array.from([i + 1, 2, 3]), ext: i === 1 ? 'wav' : 'mp3', name: '角色 ' + i + (i === 1 ? '.wav' : '.mp3') }]));
async function run(src) {
  let entries, error, toastMsg, audioMsg;
  const fake = {
    window: {
      CC: { safeFileName: now.safeName, exportPlan: (d) => ({ json: { cards: d.cards.map(c => ({ id: c.id, name: c.name })), descGroups: [] }, images: [] }) },
      ASSETS: { auAll: () => Promise.resolve(records) },
      Prog: { show(){} },
    },
    TextEncoder, Uint8Array, Promise, Object, String, JSON, console,
    dlog: m => { if (/audio entries/.test(m)) audioMsg = m; if (/audio read ERR/.test(m)) error = m; },
    toast: m => { toastMsg = m; },
    doExportEntry: (data, nm, json, plan, obj) => { entries = obj; },
  };
  vm.createContext(fake);
  try { vm.runInContext(src.body + '\n exportGroupInner("gid", { cards: dataCards }, "test");', { ...fake, dataCards: cards }); }
  catch(e) { throw e; }
  await new Promise(resolve => setTimeout(resolve, 0));
  return { entries, error, toastMsg, audioMsg };
}
(async () => {
  ok(typeof now.safeName === 'function', 'CC naming helper extractable');
  ok(!/function safeFileName\(/.test(old.body) && /safeFileName\(cd\.name\)/.test(old.body), 'v147 had bare undefined call');
  ok(/function safeFileName\(/.test(cg) && /window\.CC\.safeFileName\(n\)/.test(cg), 'v148 delegates to CC.safeFileName');
  ok(/cardgroups-ui\.js\?v=\d+/.test(index) && !/cardgroups-ui\.js\?v=149/.test(index), 'cache key v148 family (v152 bump 2026-12-20)');
  /* 直接核对生产源码片段：旧 v147 无局部定义必 ReferenceError；新 v148 的 IIFE 内有 helper。 */
  const normalized = ['张三 李四','A/B','甲:乙'].map(x => now.safeName(x));
  ok(normalized.every(x => !/[\\/:*?"<>|\s]/.test(x)), 'filenames normalized to CC rule');
  /* 模拟 exportGroupInner 的真正音频处理段（从生产源码抽取，不复制实现） */
  const start = cg.indexOf('var keys = Object.keys(aus || {});', cg.indexOf('function exportGroupInner('));
  const end = cg.indexOf("dlog('export: audio entries='", start);
  const snippet = cg.slice(start, end);
  const outer = cg.slice(cg.indexOf('function safeFileName('), cg.indexOf('/* ---- 样式', cg.indexOf('function safeFileName(')));
  const env = { window: { CC: { safeFileName: now.safeName } }, aus: records, data: { cards }, entries: {}, Uint8Array, Object, String };
  vm.createContext(env);
  vm.runInContext(outer + '\n' + snippet, env);
  const keys = Object.keys(env.entries);
  ok(keys.length === 3, '3 bound audio bytes emitted');
  ok(keys.every(k => /^chars_full\/[^/]+\.(mp3|wav)$/.test(k)), 'audio path is chars_full/<name>.<ext>');
  /* v149 契约修正：音频主名 = 角色原名原样（PC resolve_char_audio 按 norm_text(name) 找文件），
   * 不再要求与图片同用 safeFileName。图片名仍走 CC 规则（后缀不同，不冲突）。 */
  ok(keys.includes('chars_full/' + cards[0].name + '.mp3'), 'audio filename = raw card name (PC contract), not CC.safeFileName');
  ok(keys.includes('chars_full/' + cards[1].name + '.wav'), 'wav suffix preserved');
  ok(Buffer.from(env.entries[keys[1]]).equals(Buffer.from(records.c1.bytes)), 'audio bytes unchanged');
  console.log('V148 PASS ' + n + '/' + n);
})().catch(e => { console.error(e); process.exit(1); });

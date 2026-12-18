/* v142 专项：键盘避让三信号（老板 2026-12-18：输入框被软键盘盖住）
 * 把 cardgroups-ui.js 的 kb hook 真实加载进假 window，分别模拟三种信号，
 * 断言 body 的 kb-open 类与 --kb-h 变量，重点验「键盘收起能回落」。
 * 运行：node tests/v142-keyboard-avoid.test.cjs */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const src = fs.readFileSync(path.join(__dirname, '..', 'www', 'cardgroups-ui.js'), 'utf8');
let pass = 0, fail = 0;
function ok(name, cond, why) {
  if (cond) { pass++; console.log('  PASS ' + name); }
  else { fail++; console.log('  FAIL ' + name + (why ? '  <-- ' + why : '')); }
}
/* 只截 kb hook 那段 IIFE（从 "(function(){" 到 "/* v59i" 之前） */
const a = src.indexOf('/* v139 ①：键盘避让');
const b = src.indexOf('/* v59i：真机排障日志');
const hook = src.slice(a, b);

function mkWorld(opts) {
  opts = opts || {};
  const cls = new Set(), vars = {};
  const vvListeners = {}, winListeners = {}, docListeners = {};
  const pluginEvents = {};
  let vvH = opts.vvH, innerH = opts.innerH, docH = opts.docH;
  const body = { classList: { add: c => cls.add(c), remove: c => cls.delete(c) }, style: {} };
  const html = { style: { setProperty: (k, v) => { vars[k] = v; } }, clientHeight: docH };
  const plugin = opts.plugin ? Object.assign({
    watch: () => Promise.resolve(),
    ime: () => Promise.resolve({ height: opts.imeH || 0, navBottom: 0 }),
    addListener: (n, cb) => { (pluginEvents[n] = pluginEvents[n] || []).push(cb); },
  }, opts.plugin) : null;
  const sb = {
    console, setTimeout: f => { try { f(); } catch (e) { } }, clearTimeout,
    Math, Promise, Object, String, Number, RegExp, Error,
    document: {
      body, documentElement: html, activeElement: null,
      addEventListener: (n, f) => { (docListeners[n] = docListeners[n] || []).push(f); },
    },
    navigator: {},
  };
  sb.window = sb;
  sb.innerWidth = 1080; sb.innerHeight = innerH;
  sb.devicePixelRatio = opts.dpr || 3;
  sb.addEventListener = (n, f) => { (winListeners[n] = winListeners[n] || []).push(f); };
  sb.Capacitor = plugin ? { Plugins: { KeyboardInset: plugin } } : undefined;
  if (vvH != null) {
    sb.visualViewport = {
      get height() { return vvH; },
      addEventListener: (n, f) => { (vvListeners[n] = vvListeners[n] || []).push(f); },
    };
  }
  vm.createContext(sb);
  vm.runInContext(hook, sb, { filename: 'kb-hook.js' });
  const fire = (m) => Object.keys(m).forEach(n => m[n].forEach(f => f({ type: n, target: null, detail: {} })));
  return {
    sb, cls, vars, pluginEvents,
    setVV: h => { vvH = h; }, setInner: h => { sb.innerHeight = innerH = h; }, setDoc: h => { html.clientHeight = h; },
    vvResize: () => fire(vvListeners), winResize: () => fire(winListeners),
    pluginPush: h => (pluginEvents.keyboardHeight || []).forEach(f => f({ height: h })),
    kbOpen: () => cls.has('kb-open'), kbH: () => vars['--kb-h'],
  };
}
const tick = () => new Promise(r => setImmediate(r));

(async () => {
  console.log('[1] 无原生插件：visualViewport 收缩 → 抬升；恢复 → 回落');
  {
    const w = mkWorld({ innerH: 1200, docH: 1200, vvH: 1200 });
    await tick();
    ok('初始未抬升', !w.kbOpen() && w.kbH() === '0px');
    w.setVV(600); w.vvResize();
    ok('vv 收缩 600 → --kb-h=600px', w.kbOpen() && w.kbH() === '600px');
    w.setVV(1200); w.vvResize();
    ok('vv 恢复 → 回落', !w.kbOpen() && w.kbH() === '0px');
  }
  console.log('[2] visualViewport 不动（真机现象）：窗口 resize 生效');
  {
    const w = mkWorld({ innerH: 1200, docH: 1200, vvH: 1200 });
    await tick();
    w.setInner(500); w.winResize();
    ok('innerHeight 缩到 500 → --kb-h=700px', w.kbOpen() && w.kbH() === '700px');
    w.setInner(1200); w.winResize();
    ok('窗口恢复 → 回落', !w.kbOpen() && w.kbH() === '0px');
  }
  console.log('[3] 只有原生信号（vv 不动、窗口不缩）：IME 高度 → 抬升；收起 → 回落');
  {
    const w = mkWorld({ innerH: 1200, docH: 1200, vvH: 1200, plugin: true, imeH: 0, dpr: 3 });
    await tick();
    ok('初始 IME=0 不抬升', !w.kbOpen());
    w.pluginPush(900);                       /* 900 物理 px = 300 CSS px */
    ok('IME 900px/dpr3 → --kb-h=300px', w.kbOpen() && w.kbH() === '300px');
    w.pluginPush(0);
    ok('IME 收起(0) → 回落（关键：不被残留值卡住）', !w.kbOpen() && w.kbH() === '0px');
  }
  console.log('[4] 原生信号与 vv 同时存在：取最大；两者都归零才回落');
  {
    const w = mkWorld({ innerH: 1200, docH: 1200, vvH: 1200, plugin: true, imeH: 0, dpr: 2 });
    await tick();
    w.setVV(900); w.vvResize(); w.pluginPush(400);     /* vv=300, nat=200 */
    ok('取最大 300', w.kbH() === '300px');
    w.setVV(1200); w.vvResize();                        /* vv 归零，nat 仍 200 */
    ok('仅 vv 归零仍保持（原生仍报键盘在）', w.kbOpen() && w.kbH() === '200px');
    w.pluginPush(0);
    ok('两者都归零 → 回落', !w.kbOpen() && w.kbH() === '0px');
  }
  console.log('[5] 小抖动不触发（≤60px 阈值）');
  {
    const w = mkWorld({ innerH: 1200, docH: 1200, vvH: 1200, plugin: true, imeH: 0, dpr: 1 });
    await tick();
    w.pluginPush(40);
    ok('40px 不抬升', !w.kbOpen());
  }
  console.log('[6] 插件缺失/抛错不影响页面');
  {
    const w = mkWorld({ innerH: 1200, docH: 1200, vvH: 1200, plugin: { watch: () => Promise.reject(new Error('x')), ime: () => Promise.reject(new Error('y')) } });
    await tick();
    ok('watch/ime 拒绝时不抛、不抬升', !w.kbOpen());
    const w2 = mkWorld({ innerH: 1200, docH: 1200, vvH: 1200 });
    await tick();
    ok('无 Capacitor 对象时正常初始化', !w2.kbOpen());
  }
  console.log('[7] 源码接线');
  ok('原生插件已注册（MainActivity）', /registerPlugin\(KeyboardInsetPlugin\.class\);/.test(fs.readFileSync(path.join(__dirname, '..', 'android', 'app', 'src', 'main', 'java', 'com', 'sinigli', 'supersplat', 'MainActivity.java'), 'utf8')));
  const java = fs.readFileSync(path.join(__dirname, '..', 'android', 'app', 'src', 'main', 'java', 'com', 'sinigli', 'supersplat', 'KeyboardInsetPlugin.java'), 'utf8');
  ok('插件读 ime() insets', /WindowInsetsCompat\.Type\.ime\(\)/.test(java));
  ok('监听不消费 insets（返回原值）', /return insets;\s*\/\* 不消费 \*\//.test(java));
  ok('监听挂 WebView（getBridge().getWebView()，非不存在的 getView）', /getBridge\(\)\.getWebView\(\)/.test(java) && !/getView\(\)/.test(java));
  ok('v139 的 CSS 避让规则仍在', /\.kb-open \.cgm-sheet\{bottom:auto;height:calc\(100vh - var\(--kb-h,0px\)\)/.test(src));
  ok('日志同时记三信号（真机可判哪条生效）', /dlogKb\('sig vv='/.test(src));

  console.log('');
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });

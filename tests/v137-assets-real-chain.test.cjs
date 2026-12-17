/* v137 真实链路回归：用真浏览器内核（WebView 同款语义）跑 assets.js / assets-ui.js / cardgroups-ui.js。
 * 背景：v134~v136 的"回归全绿"全是静态检查 + 不加载这几个脚本的旧用例，所以
 *   ① dlog 未定义（v135 引入）② 场景图元数据从没落盘（v134 引入）两个缺陷一个都没拦住。
 * 本用例按脚本真实加载顺序执行，跑不通或断言不过 = 非零退出。 */
'use strict';
const fs = require('fs');
const path = require('path');

const WWW = process.env.V137_WWW || path.join(__dirname, '..', 'www');
const EDGE = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
              'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find((p) => fs.existsSync(p));
if (!EDGE) { console.error('SKIP msedge not found'); process.exit(0); }

const read = (f) => fs.readFileSync(path.join(WWW, f), 'utf8');
/* 页面里按 index.html 的真实顺序内联这些脚本（不依赖网络/CDN） */
const ORDER = ['av-common.js', 'charcards.js', 'cardgroups.js', 'cardgroups-full.js',
               'assets.js', 'cardgroups-ui.js', 'assets-ui.js'];
const scripts = (process.env.V137_PRELOAD ? '<script>' + process.env.V137_PRELOAD + '</script>' : '') + ORDER.map((f) => '<script>\n' + read(f).replace(/<\/script>/g, '<\\/script>') + '\n</script>').join('\n');
const test = `
(function () {
  var R = { steps: [], fail: 0 };
  function ok(name, cond, extra) {
    R.steps.push((cond ? 'PASS ' : 'FAIL ') + name + (extra ? ' :: ' + extra : ''));
    if (!cond) R.fail++;
  }
  function uncaught(msg) { R.steps.push('FAIL uncaught: ' + msg); R.fail++; }
  window.addEventListener('error', function (e) { uncaught(e.message + ' @' + e.filename + ':' + e.lineno); });
  window.addEventListener('unhandledrejection', function (e) { uncaught('unhandledrejection ' + (e.reason && e.reason.message || e.reason)); });

  function step(n, fn) { try { return fn(); } catch (e) { R.steps.push('FAIL ' + n + ' threw: ' + (e && e.stack || e)); R.fail++; } }

  window.__run = function () {
    var done = function () {
      R.logs = window.__LOGS.slice();
      R.ls = localStorage.getItem('moyutai-scenegroups-v1');
      document.title = 'RESULT';
      window.__RESULT = R;
    };
    Promise.resolve()
      .then(function () {
        step('load', function () {
          ok('ASSETS loaded', !!window.ASSETS);
          ok('ASSETS_UI loaded', !!window.ASSETS_UI);
          ok('__cardgroups loaded', !!(window.__cardgroups && window.__cardgroups.open));
          ok('indexedDB available', typeof indexedDB !== 'undefined');
        });
      })
      /* ---------- 场景图：单图导入同款调用（FileReader.readAsDataURL 的结果） ---------- */
      .then(function () {
        return step('scene-img', function () {
          var A = window.ASSETS;
          var r = A.create('v137场景组');
          ok('create group', r.ok, JSON.stringify(r));
          var gid = r.id;
          var du = 'data:image/png;base64,' + btoa('\\x89PNG\\\\r\\\\n\\\\x1a\\\\nFAKE');
          return A.imgAdd(gid, '场景A', du).then(function (a) {
            ok('imgAdd ok', a && a.ok, JSON.stringify(a));
            ok('imgAdd has no sync-throw side effect', true);
            var after = JSON.parse(localStorage.getItem('moyutai-scenegroups-v1'));
            var g = after.groups.filter(function (x) { return x.id === gid; })[0];
            ok('metadata persisted items=1 (v134 bug)', !!g && g.items.length === 1 && g.items[0].name === '场景A', JSON.stringify(g && g.items));
            ok('metadata ext=png', !!g && g.items[0].ext === 'png');
            return A.imgGet(gid, '场景A').then(function (got) {
              ok('imgGet returns bytes', got === du);
              return A.imgAll(gid);
            }).then(function (all) {
              ok('imgAll has 1', Object.keys(all).length === 1 && all['场景A'] === du);
              return A.sceneExportPlan(gid);
            }).then(function (p) {
              ok('sceneExportPlan images=1 orphan=0', p.ok && p.images.length === 1 && p.orphan === 0, JSON.stringify({ i: p.images.length, o: p.orphan }));
              /* 第二张图，然后删一张、改一张名 —— 读改写同对象全覆盖 */
              var du2 = 'data:image/jpeg;base64,' + btoa('JPEGFAKE');
              return A.imgAdd(gid, '场景B', du2);
            }).then(function (b) {
              ok('imgAdd 2nd ok ext=jpg', b && b.ok && b.ext === 'jpg', JSON.stringify(b));
              return A.imgDel(gid, '场景A');
            }).then(function () {
              var g1 = JSON.parse(localStorage.getItem('moyutai-scenegroups-v1')).groups.filter(function (x) { return x.id === gid; })[0];
              ok('imgDel persisted items=1 name=场景B', g1.items.length === 1 && g1.items[0].name === '场景B', JSON.stringify(g1.items));
              return A.imgRename(gid, '场景B', '场景C');
            }).then(function (rn) {
              ok('imgRename ok', rn && rn.ok, JSON.stringify(rn));
              var g2 = JSON.parse(localStorage.getItem('moyutai-scenegroups-v1')).groups.filter(function (x) { return x.id === gid; })[0];
              ok('imgRename persisted name=场景C', g2.items.length === 1 && g2.items[0].name === '场景C', JSON.stringify(g2.items));
              return A.imgGet(gid, '场景C');
            }).then(function (got) {
              ok('renamed image bytes moved', !!got);
            });
          });
        });
      })
      /* ---------- 场景 zip 导入计划 + apply（assets-ui.importSceneZip 走的就是这两个） ---------- */
      .then(function () {
        return step('scene-zip-plan', function () {
          var A = window.ASSETS;
          var data = { schema: 'moyutai.scenegroups.v1', name: 'v137导入组', scenes: [
            { name: '导入图1', file: 'scenes/导入图1.png' }, { name: '导入图2', file: 'scenes/导入图2.jpg' } ] };
          var u81 = new TextEncoder().encode('PNGDATA1'), u82 = new TextEncoder().encode('JPGDATA2');
          var imgMap = { 'scenes/导入图1.png': u81, '导入图1.png': u81, 'scenes/导入图2.jpg': u82, '导入图2.jpg': u82 };
          var plan = A.importSceneZipPlan(data, imgMap, null);
          ok('plan ok newGroup add=2 skip=0', plan.ok && plan.newGroup && plan.add.length === 2 && plan.skip.length === 0, JSON.stringify({ a: plan.add && plan.add.length, s: plan.skip && plan.skip.length }));
          return A.applySceneZipPlan(plan).then(function (res) {
            ok('apply ok added=2 failed=0', res.ok && res.added === 2 && res.failed === 0, JSON.stringify(res));
            var g = JSON.parse(localStorage.getItem('moyutai-scenegroups-v1')).groups.filter(function (x) { return x.name === 'v137导入组'; })[0];
            ok('apply persisted items=2 (this is what the grid renders)', !!g && g.items.length === 2, JSON.stringify(g && g.items));
            /* 再导一次同包：应全部按同名跳过，守恒 2 = 0 + 2 */
            var plan2 = A.importSceneZipPlan(data, imgMap, A.findByName('v137导入组'));
            ok('re-import plan add=0 skip=2', plan2.ok && plan2.add.length === 0 && plan2.skip.length === 2, JSON.stringify({ a: plan2.add.length, s: plan2.skip.length }));
            return A.applySceneZipPlan(plan2);
          }).then(function (res2) {
            ok('re-import apply added=0 skipped=2 ok', res2.ok && res2.added === 0 && res2.skipped === 2 && res2.failed === 0, JSON.stringify(res2));
            var g = JSON.parse(localStorage.getItem('moyutai-scenegroups-v1')).groups.filter(function (x) { return x.name === 'v137导入组'; })[0];
            ok('re-import no duplicate items=2', g.items.length === 2, String(g.items.length));
          });
        });
      })
      /* ---------- 卡组：建组 → 绑音频（auPut 同款）→ 导出计划 ---------- */
      .then(function () {
        return step('card-audio', function () {
          var CCG = window.CCG, A = window.ASSETS, CC = window.CC;
          ok('CCG present', !!CCG && !!CCG.importPack);
          var v2 = CC.importFromParts({ schema: 'moyutai.charcards.v2', descGroups: [], cards: [
            { id: 'c1', name: '小圆', tag: '主' }, { id: 'c2', name: '焰', tag: '' } ] }, {});
          var r = CCG.importPack('v137音频组', v2);
          ok('importPack ok', !!r, JSON.stringify(r));
          var gid = r.id;
          var bytes = new TextEncoder().encode('ID3FAKEMP3BYTES').buffer;
          return A.auPut(gid, 'c1', bytes, 'audio/mpeg', '小圆.mp3').then(function () {
            var cg = CCG.get(gid);
            var c1 = cg.cards.filter(function (x) { return x.id === 'c1'; })[0];
            c1.audioFile = '小圆.mp3'; CCG.saveData(gid, cg);
            return A.auAll(gid);
          }).then(function (aus) {
            ok('auAll count=1', Object.keys(aus).length === 1, String(Object.keys(aus).length));
            ok('auAll bytes intact', aus.c1 && aus.c1.bytes && aus.c1.bytes.byteLength === 15 && aus.c1.ext === 'mp3', JSON.stringify(aus.c1 && { n: aus.c1.name, e: aus.c1.ext, b: aus.c1.bytes && aus.c1.bytes.byteLength }));
            var plan = CC.exportPlan(CCG.get(gid), { inline: false });
            ok('exportPlan inline:false json has no dataURL', plan.json.cards.length === 2 && !plan.json.cards.some(function (c) { return c.img || c.imgFull; }), JSON.stringify(plan.json.cards.map(function (c) { return Object.keys(c); })));
            /* v136 契约：导出条目名必须是 chars_full/<角色名>.<ext>（PC voice_replace 同目录同主名） */
            ok('audio entry name contract', (function () { var cd = CCG.get(gid).cards.filter(function (x) { return x.id === 'c1'; })[0]; return 'chars_full/' + cd.name + '.' + (aus.c1.ext || 'mp3') === 'chars_full/小圆.mp3'; })());
          });
        });
      })
      .then(function () {
        ok('no uncaught errors', R.fail === 0, 'fail=' + R.fail);
        done();
      }, function (e) { R.steps.push('FAIL chain rejected: ' + (e && e.stack || e)); R.fail++; done(); });
  };
})();
`;
/* preload：把 __avCommon.dlog 的输出截下来（真机走 Capacitor DebugLog，这里没有插件 → console.log 分支） */
const html = '<!doctype html><html><head><meta charset="utf-8"><title>RUN</title></head><body>' +
  '<script>window.__LOGS=[];(function(){var ol=console.log;console.log=function(){try{window.__LOGS.push(Array.prototype.map.call(arguments,String).join(" "));}catch(e){}ol.apply(console,arguments);};})();</script>' +
  scripts + '<script>\n' + test + '\n</script>' +
  '<script>setTimeout(function(){window.__run();},50);</script></body></html>';
const outDir = path.join(__dirname, '..', 'tmp', 'v137-regress');
fs.mkdirSync(outDir, { recursive: true });
const htmlPath = path.join(outDir, 'page.html').replace(/\\/g, '/');
const profile = path.join(outDir, 'profile').replace(/\\/g, '/');
fs.writeFileSync(htmlPath, html, 'utf8');

/* CDP：Node 24 自带全局 WebSocket，不依赖 ws/puppeteer。--remote-debugging-pipe 在 Windows 上要裸管道，走 port 更稳。 */
const PORT = 9337 + Math.floor(Math.random() * 400);
const child = require('child_process').spawn(EDGE, ['--headless=new', '--disable-gpu', '--no-first-run', '--remote-debugging-port=' + PORT,
  '--user-data-dir=' + profile, '--allow-file-access-from-files', 'about:blank'], { stdio: 'ignore' });
const http = require('http');
const getJson = (url) => new Promise((res, rej) => http.get(url, (r) => { let d = ''; r.on('data', (c) => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  let R = null, err = '';
  try {
    let targets = null;
    for (let i = 0; i < 60; i++) { try { targets = await getJson('http://127.0.0.1:' + PORT + '/json/list'); break; } catch (e) { await sleep(250); } }
    if (!targets) throw new Error('CDP endpoint never came up');
    const page = targets.filter((t) => t.type === 'page')[0];
    if (!page) throw new Error('no page target');
    /* 结果不进 DOM：页面跑完把 JSON 写进 document.title（CDP 可直接读） */
    fs.writeFileSync(htmlPath, html.replace('document.title = \'RESULT\';', 'document.title = \'R:\' + JSON.stringify(R);'), 'utf8');
    const ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const pending = {};
    ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.id && pending[m.id]) { pending[m.id](m); delete pending[m.id]; }
      if (m.method === 'Runtime.exceptionThrown') err += 'EXC ' + JSON.stringify(m.params.exceptionDetails.exception && m.params.exceptionDetails.exception.description || m.params.exceptionDetails.text) + '\n';
      if (m.method === 'Runtime.consoleAPICalled' && /error|warning/.test(m.params.type)) err += m.params.type.toUpperCase() + ' ' + m.params.args.map((x) => x.value || x.description || '').join(' ') + '\n'; };
    const send = (method, params) => new Promise((res) => { const i = ++id; pending[i] = res; ws.send(JSON.stringify({ id: i, method, params: params || {} })); });
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Page.navigate', { url: 'file:///' + htmlPath });
    let title = '';
    for (let i = 0; i < 120; i++) { await sleep(250); const r = await send('Runtime.evaluate', { expression: 'document.title', returnByValue: true }); title = r.result && r.result.result && r.result.result.value || ''; if (title.indexOf('R:') === 0) break; }
    if (title.indexOf('R:') !== 0) { const d = await send('Runtime.evaluate', { expression: 'JSON.stringify({run: typeof window.__run, blocks: document.scripts.length, A: typeof window.ASSETS, U: typeof window.ASSETS_UI, CM: typeof (window.__avCommon && window.__avCommon.dlog), logs: (window.__LOGS||[]).slice(-5)})', returnByValue: true }); throw new Error('no result. title=' + title + ' diag=' + (d.result && d.result.result && d.result.result.value) + ' ' + err); }
    R = JSON.parse(title.slice(2));
  } finally {
    try { child.kill(); } catch (e) { }
  }
  if (!R) throw new Error('inconclusive');
  if (err) R.steps.push('NOTE console: ' + err.trim().slice(0, 600));
  return R;
})().then((R) => {
  for (const s of R.steps) console.log(s);
  console.log('--- captured logs (' + (R.logs || []).length + ') ---');
  for (const l of (R.logs || []).slice(0, 40)) console.log(l);
  console.log(R.fail === 0 ? 'V137-REGRESS PASS' : 'V137-REGRESS FAIL fail=' + R.fail);
  process.exit(R.fail === 0 ? 0 : 1);
}, (e) => { console.error('REGRESS-INCONCLUSIVE: ' + (e && e.message || e)); process.exit(2); });


/* v147 MYT-0012 结项收尾测试
 *  ① 老板 12-18 18:47：「audio 文件夹不要兼容了」——导入只认 chars_full/<名>.mp3|wav
 *  ② 老板 12-18 18:47 选 A：场景图改名 → 工程打开时检测失效引用并批量更新（F-07）
 *  ③ 工程 key 统一：dock 与 projects 都读 window.__sceneProjectName
 * 运行：node tests/v147-scene-rename-sync.test.cjs  */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
const www = (f) => fs.readFileSync(path.join(root, 'www', f), 'utf8');
const assetsSrc = www('assets.js');
const syncSrc = www('scene-rename-sync.js');
const avSrc = www('av-ui.js');
const pjSrc = www('projects-ui.js');
const cgSrc = www('cardgroups-ui.js');
const auiSrc = www('assets-ui.js');
const html = www('index.html');

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name + (extra ? '  [' + extra + ']' : '')); }
}

/* ---------- 1. 音频导入：audio/ 分支彻底删除 ---------- */
console.log('[1] 音频导入只认 chars_full/（老板 12-18 18:47 指令①）');
ok('cardgroups-ui 不再有 audio/ 导入分支', !/\^audio\\\//.test(cgSrc));
ok('cardgroups-ui 仍认 chars_full/ 音频', /\^chars_full\\\//.test(cgSrc) && /\(mp3\|wav\)/.test(cgSrc));
ok('assets.js 注释不再宣称兼容 audio/', !/audio\/<角色名>/.test(assetsSrc) && /v147/.test(assetsSrc));
/* 只查「路径前缀」用法：audio/wav、audio/mpeg 这类 mime 不算 */
const pathRefs = (cgSrc.match(/['"]audio\/(?!mpeg|wav|mp3|ogg)/g) || []).length;
ok('cardgroups-ui 无 audio/ 条目路径字面量', pathRefs === 0, 'hits=' + pathRefs);

/* ---------- 2. 改名台账：pendingRenames 只给「旧名已失效且新名存在」的配对 ---------- */
console.log('[2] 改名台账 pendingRenames / consumeRenames');
const lsData = {};
const sandbox = {
  console: { log() {}, warn() {}, error() {} },
  localStorage: {
    getItem: (k) => (Object.prototype.hasOwnProperty.call(lsData, k) ? lsData[k] : null),
    setItem: (k, v) => { lsData[k] = String(v); },
    removeItem: (k) => { delete lsData[k]; }
  },
  indexedDB: { open: () => ({}) },
  atob: (s) => Buffer.from(s, 'base64').toString('binary'),
  btoa: (s) => Buffer.from(s, 'binary').toString('base64'),
  setTimeout, clearTimeout
};
sandbox.window = sandbox;
sandbox.global = sandbox;
vm.runInNewContext(assetsSrc, sandbox, { filename: 'assets.js' });
const A = sandbox.ASSETS;
ok('ASSETS 已加载', !!A && !!A.pendingRenames && !!A.consumeRenames && !!A.clearRenames);

lsData['moyutai-scenegroups-v1'] = JSON.stringify({ schema: 'moyutai.scenegroups.v1', groups: [
  { id: 'g1', name: '测试场景2', items: [{ name: '大教室' }, { name: '走廊' }] }
] });
lsData['moyutai-scenegroup-renames-v1'] = JSON.stringify({ g1: { '教室': '大教室', '操场': '不存在' } });
let pairs = A.pendingRenames('g1', ['教室', '操场', '走廊', '大教室', '']);
ok('旧名→新名 有效才返回', pairs.length === 1 && pairs[0].from === '教室' && pairs[0].to === '大教室', JSON.stringify(pairs));
ok('新名本身不算失效引用', A.pendingRenames('g1', ['大教室']).length === 0);
ok('未知组无配对', A.pendingRenames('gX', ['教室']).length === 0);

/* 连续改名 A→B→C 的链式记录：中间名不在组内时不出配对 */
lsData['moyutai-scenegroup-renames-v1'] = JSON.stringify({ g1: { '教室': '旧走廊', '操场': '不存在' } });
lsData['moyutai-scenegroups-v1'] = JSON.stringify({ schema: 'moyutai.scenegroups.v1', groups: [
  { id: 'g1', name: '测试场景2', items: [{ name: '大教室' }, { name: '走廊' }] }
] });
ok('中间名不在组内 → 不出配对（避免错链）', A.pendingRenames('g1', ['教室']).length === 0);

A.consumeRenames('g1', ['教室']);
let led = JSON.parse(lsData['moyutai-scenegroup-renames-v1'] || '{}');
ok('consumeRenames 删掉已处理项', !(led.g1 && led.g1['教室']));
ok('consumeRenames 保留未处理项', !!(led.g1 && led.g1['操场']));
A.clearRenames('g1');
led = JSON.parse(lsData['moyutai-scenegroup-renames-v1'] || '{}');
ok('clearRenames 清空该组台账', !led.g1);

/* ---------- 3. 同步执行：视频三层与 3D 两层都改写，且失败不报成功 ---------- */
console.log('[3] SceneRenameSync 批量改写');
const confirmLog = [];
const s2 = {
  console: { log() {}, warn() {}, error() {} },
  localStorage: sandbox.localStorage,
  Promise, Object, JSON, String, Array
};
s2.window = s2;
s2.ASSETS = {
  pendingRenames: () => [{ from: '教室', to: '大教室' }]
};
s2.ASSETS_UI = {
  confirmSceneRename: (project, ps) => { confirmLog.push([project, ps.length]); return Promise.resolve(true); }
};
vm.runInNewContext(syncSrc, s2, { filename: 'scene-rename-sync.js' });
const S = s2.SceneRenameSync;
ok('SceneRenameSync 已加载', !!S && !!S.video && !!S.scene3d);

const meta = { name: 'P1', sceneGroupRef: 'g1', sceneDefault: '教室' };
const marks = { marks: [
  { id: 'seg', type: 'char_ref', seg: 's1', chars: [], _sceneSel: '教室' },
  { id: 'sp', type: 'split', seg: 's1', at: 2, _sceneSel: { '50': '教室', '75': '走廊' } }
] };
let saved = null;
S.video('P1', meta, marks, (m, k) => { saved = { m: JSON.parse(JSON.stringify(m)), k: JSON.parse(JSON.stringify(k)) }; })
  .then((changed) => {
    ok('确认后返回 changed=true', changed === true);
    ok('工程默认图改新名', meta.sceneDefault === '大教室', meta.sceneDefault);
    ok('段级 _sceneSel 改新名', marks.marks[0]._sceneSel === '大教室');
    ok('点级 50 帧改新名', marks.marks[1]._sceneSel['50'] === '大教室');
    ok('点级 75 帧保持原样', marks.marks[1]._sceneSel['75'] === '走廊');
    ok('落盘内容与内存一致', saved && saved.m.sceneDefault === '大教室' && saved.k.marks[1]._sceneSel['50'] === '大教室');
    ok('确认框只弹一次', confirmLog.length === 1 && confirmLog[0][0] === 'P1');

    /* 拒绝：不改任何东西 */
    const meta2 = { name: 'P2', sceneGroupRef: 'g1', sceneDefault: '教室' };
    const marks2 = { marks: [] };
    s2.ASSETS_UI.confirmSceneRename = () => Promise.resolve(false);
    return S.video('P2', meta2, marks2, () => { throw new Error('不应落盘'); }).then((ch) => {
      ok('取消时不改、不落盘', ch === false && meta2.sceneDefault === '教室');

      /* 落盘失败：内存回滚，且不返回成功 */
      s2.ASSETS_UI.confirmSceneRename = () => Promise.resolve(true);
      const meta3 = { name: 'P3', sceneGroupRef: 'g1', sceneDefault: '教室' };
      const marks3 = { marks: [{ id: 'a', type: 'char_ref', seg: 's1', chars: [], _sceneSel: '教室' }] };
      return S.video('P3', meta3, marks3, () => { throw new Error('quota'); }).then(
        () => { ok('落盘失败必须抛错不假报', false); },
        (e) => {
          ok('落盘失败抛错', /quota/.test(String(e && e.message || e)));
          ok('失败后工程默认图回滚', meta3.sceneDefault === '教室', meta3.sceneDefault);
          ok('失败后段级引用回滚', marks3.marks[0]._sceneSel === '教室');
        }
      );
    });
  })
  .then(() => {
    /* 3D：-def + 机位映射 */
    lsData['moyutai-scene-sg-P3D'] = 'g1';
    lsData['moyutai-scene-sg-P3D-def'] = '教室';
    lsData['moyutai-scene-shots-P3D'] = JSON.stringify({ '1': '教室', '2': '走廊' });
    s2.ASSETS_UI.confirmSceneRename = () => Promise.resolve(true);
    return S.scene3d('P3D').then((ch) => {
      ok('3D 返回 changed=true', ch === true);
      ok('3D 默认图改新名', lsData['moyutai-scene-sg-P3D-def'] === '大教室');
      const shots = JSON.parse(lsData['moyutai-scene-shots-P3D']);
      ok('3D 机位1 改新名', shots['1'] === '大教室', JSON.stringify(shots));
      ok('3D 机位2 保持原样', shots['2'] === '走廊');
    });
  })
  .then(() => {
    /* 无失效引用时不该弹窗 */
    let asked = 0;
    s2.ASSETS.pendingRenames = () => [];
    s2.ASSETS_UI.confirmSceneRename = () => { asked++; return Promise.resolve(true); };
    return S.scene3d('P4-nothing').then((ch) => {
      ok('无失效引用不弹窗不报改', ch === false && asked === 0);
    });
  })
  .then(() => {
    console.log('[4] 接线：打开工程触发 + 缓存键 + 工程 key 统一');
    ok('av-ui 打开工程调用 SceneRenameSync.video', /SceneRenameSync\.video\(projectName, S\.meta, S\.marks/.test(avSrc));
    ok('projects-ui 打开工程调用 SceneRenameSync.scene3d', /SceneRenameSync\.scene3d\(name\)/.test(pjSrc));
    ok('projects-ui 写 __sceneProjectName（dock key 对齐）', /window\.__sceneProjectName = name;/.test(pjSrc));
    ok('project 列表页清空 __sceneProjectName', /window\.__sceneProjectName = null;/.test(pjSrc));
    ok('改名后文案与新实现一致', /下次打开时可批量更新引用/.test(auiSrc) && !/下次打开时提示同步/.test(auiSrc));
    ok('ASSETS_UI 提供 confirmSceneRename', /confirmSceneRename: function \(project, pairs\)/.test(auiSrc));
    ok('index.html 引入 scene-rename-sync', /scene-rename-sync\.js\?v=147/.test(html));
    ok('index.html 缓存键 v147/v148', ['assets.js?v=147', 'cardgroups-ui.js?v=152', 'assets-ui.js?v=147', 'av-ui.js?v=155', 'av-store.js?v=151', 'projects-ui.js?v=15[678]', 'dock.js?v=15[6789]']
      .map((k) => new RegExp(k.replace(/[.?]/g, '\\$&'))).every((r) => r.test(html)), 'missing cache key');
    /* v154：机位面板的场景绑定 UI 已移除（老板 12-23），dock 侧不再需要监听该事件；
     * 事件链本身仍必须存在（sync 模块声明 + projects-ui 派发）。 */
    ok('同步完成事件链路仍在（v154 起 dock 侧不再监听）',
      /scene-rename-synced/.test(www('scene-rename-sync.js')) &&
      /dispatchEvent\(new Event\('scene-rename-synced'\)\)/.test(pjSrc));

    console.log('\n' + (fail === 0 ? 'V147 PASS ' + pass + '/' + pass : 'V147 FAIL pass=' + pass + ' fail=' + fail));
    process.exit(fail === 0 ? 0 : 1);
  })
  .catch((e) => { console.error('INCONCLUSIVE', e); process.exit(2); });

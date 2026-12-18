/* ======================================================================
 * scene-rename-sync.js — v147 MYT-0012 F-07：场景图改名后的引用同步
 *
 * 老板 2026-12-18 18:47 裁定 ② 选 A：改名要真的把已绑定工程的引用改过来，
 * 不是只在 toast 里承诺。
 *
 * 机制：ASSETS.imgRename 成功搬迁图字节后写一条台账 { 组id: { 旧名: 新名 } }
 * （moyutai-scenegroup-renames-v1）。打开工程时用当前工程里的引用名去台账里
 * 查，只把「旧名已失效、新名确实在组内」的配对标出来，弹一次确认框，
 * 用户点确认才批量改写并落盘；点取消什么都不动。
 *
 * 覆盖范围：
 *   video: meta.sceneDefault（工程默认）+ 段级 node._sceneSel + 点级
 *          point._sceneSel[frame]（导出链会转成 node.scene / point.scene）
 *   scene3d: moyutai-scene-sg-<工程>-def（工程默认图）+ 
 *            moyutai-scene-shots-<工程>（机位级映射）
 *
 * 明确不改：marks 里已导出的 scene 字段（导出是独立快照，回写会污染包）；
 * 只改内部 _sceneSel 与工程绑定，下次导出自然写新名。
 * ==================================================================== */
(function (global) {
  'use strict';

  var RENAME_SYNCED = 'scene-rename-synced';

  function dlog(msg) {
    try {
      if (global.__avCommon && global.__avCommon.dlog) return global.__avCommon.dlog(msg);
    } catch (e) { /* ignore */ }
    try { console.log('[scene-rename-sync] ' + msg); } catch (e2) { /* ignore */ }
  }

  function groupOf(meta) {
    return (meta && meta.sceneGroupRef) || '';
  }

  function pairsFor(gid, names) {
    if (!gid || !global.ASSETS || !global.ASSETS.pendingRenames) return [];
    try { return global.ASSETS.pendingRenames(gid, names) || []; } catch (e) { return []; }
  }

  function ask(projectName, pairs) {
    if (!global.ASSETS_UI || !global.ASSETS_UI.confirmSceneRename) {
      dlog('no ASSETS_UI.confirmSceneRename, skip');
      return Promise.resolve(false);
    }
    try {
      return Promise.resolve(global.ASSETS_UI.confirmSceneRename(projectName, pairs));
    } catch (e) {
      dlog('confirm threw: ' + (e && e.message || e));
      return Promise.resolve(false);
    }
  }

  /* ---------- 视频工程（三层场景） ---------- */
  /* 返回 Promise<boolean> changed；改完通过 save(meta, marks) 落盘，
   * 落盘抛错时把内存改回原值并 reject —— 不允许「内存改了盘没写」的假成功。 */
  function video(projectName, meta, marks, save) {
    var gid = groupOf(meta);
    if (!gid || !meta || !marks || !Array.isArray(marks.marks)) return Promise.resolve(false);

    /* 先扫出所有出现过的场景名（默认 + 段 + 点） */
    var names = [], seen = {};
    function add(n) {
      if (typeof n !== 'string' || !n || seen[n]) return;
      seen[n] = true; names.push(n);
    }
    add(meta.sceneDefault);
    marks.marks.forEach(function (m) {
      if (!m) return;
      if (typeof m._sceneSel === 'string') add(m._sceneSel);
      else if (m._sceneSel && typeof m._sceneSel === 'object') {
        Object.keys(m._sceneSel).forEach(function (k) { add(m._sceneSel[k]); });
      }
    });

    var pairs = pairsFor(gid, names);
    if (!pairs.length) return Promise.resolve(false);
    var map = {};
    pairs.forEach(function (p) { map[p.from] = p.to; });

    return ask(projectName, pairs).then(function (yes) {
      if (!yes) return false;

      /* 快照原值，落盘失败可回滚 */
      var oldDefault = meta.sceneDefault;
      var oldSel = marks.marks.map(function (m) {
        if (!m || !m._sceneSel) return undefined;
        return JSON.parse(JSON.stringify(m._sceneSel));
      });

      if (typeof meta.sceneDefault === 'string' && map[meta.sceneDefault]) {
        meta.sceneDefault = map[meta.sceneDefault];
      }
      marks.marks.forEach(function (m) {
        if (!m || !m._sceneSel) return;
        if (typeof m._sceneSel === 'string') {
          if (map[m._sceneSel]) m._sceneSel = map[m._sceneSel];
        } else if (typeof m._sceneSel === 'object') {
          Object.keys(m._sceneSel).forEach(function (k) {
            var v = m._sceneSel[k];
            if (typeof v === 'string' && map[v]) m._sceneSel[k] = map[v];
          });
        }
      });

      try {
        save(meta, marks);
      } catch (e) {
        /* 回滚 */
        meta.sceneDefault = oldDefault;
        marks.marks.forEach(function (m, i) { if (oldSel[i] !== undefined) m._sceneSel = oldSel[i]; });
        dlog('save failed, rolled back: ' + (e && e.message || e));
        return Promise.reject(e);
      }

      try { global.ASSETS.consumeRenames(gid, pairs.map(function (p) { return p.from; })); } catch (e2) { /* 台账清理失败不影响本次结果 */ }
      dlog('video sync done project=' + projectName + ' pairs=' + pairs.length);
      try { global.dispatchEvent(new Event(RENAME_SYNCED)); } catch (e3) { /* ignore */ }
      return true;
    });
  }

  /* ---------- 3D 工程（工程默认图 + 机位级映射） ---------- */
  function scene3d(projectName) {
    if (!projectName) return Promise.resolve(false);
    var sgKey = 'moyutai-scene-sg-' + projectName;
    var defKey = sgKey + '-def';
    var shotsKey = 'moyutai-scene-shots-' + projectName;
    var gid = null, def = null, shots = null;
    try {
      gid = localStorage.getItem(sgKey);
      def = localStorage.getItem(defKey);
      var raw = localStorage.getItem(shotsKey);
      shots = raw ? JSON.parse(raw) : null;
    } catch (e) { /* 存储不可用 */ }
    if (!gid) return Promise.resolve(false);

    var names = [], seen = {};
    function add(n) { if (typeof n === 'string' && n && !seen[n]) { seen[n] = true; names.push(n); } }
    add(def);
    if (shots && typeof shots === 'object') Object.keys(shots).forEach(function (k) { add(shots[k]); });

    var pairs = pairsFor(gid, names);
    if (!pairs.length) return Promise.resolve(false);
    var map = {};
    pairs.forEach(function (p) { map[p.from] = p.to; });

    return ask(projectName, pairs).then(function (yes) {
      if (!yes) return false;
      var nextDef = (typeof def === 'string' && map[def]) ? map[def] : def;
      var nextShots = null;
      if (shots && typeof shots === 'object') {
        nextShots = {};
        Object.keys(shots).forEach(function (k) {
          var v = shots[k];
          nextShots[k] = (typeof v === 'string' && map[v]) ? map[v] : v;
        });
      }
      try {
        if (nextDef != null) localStorage.setItem(defKey, nextDef);
        if (nextShots) localStorage.setItem(shotsKey, JSON.stringify(nextShots));
      } catch (e) {
        dlog('3d write failed: ' + (e && e.message || e));
        return Promise.reject(e);
      }
      try { global.ASSETS.consumeRenames(gid, pairs.map(function (p) { return p.from; })); } catch (e2) { /* ignore */ }
      dlog('3d sync done project=' + projectName + ' pairs=' + pairs.length);
      try { global.dispatchEvent(new Event(RENAME_SYNCED)); } catch (e3) { /* ignore */ }
      return true;
    });
  }

  global.SceneRenameSync = { video: video, scene3d: scene3d, EVENT: RENAME_SYNCED };
})(window);

/* 摸鱼台（SuperSplat fork）Dock Overhaul — 移动端分组工具栏
 * 当前版本：v11（2026-10-17 交互重构：撤销/重做上顶栏，测量入右栏，底栏五连=选择/游标/删除/变换/导演台，场景入口移入导演台面板）
 *
 * 架构总览（详见仓库 DOCK.md）：
 *   三个停靠组：顶=菜单组（文件/编辑/选择/渲染/帮助/场景） 底=编辑组（选择/变换/裁剪/测量+撤销/重做） 右=视图组（相机/显示/定位）
 *   核心思路：把 SS 原有按钮 DOM（含事件）重挂进 dock —— 功能零重写，只管布局与手势
 *   全屏层（z1300）：所有弹窗（#dialog 系列）+ 场景/外观/浮层/设置面板，统一全屏列表风+左上角返回
 *
 * ⚠ 维护红线（历次真机事故总结，改前必读）：
 *   1. 给 PCUI 组件写 display 时必须同时考虑 .pcui-hidden 态（v6.1 启动鬼影弹窗根因）
 *   2. 全屏规则用 100% 不用 100vw/vh（滚动条差 → 真机右侧漏缝）；z-index 统一 1300
 *   3. SS 打开外观/浮层/设置面板时会内联写 top 锚定定位，必须 MutationObserver 钳位回原点（v6.3 top:-376 根因）
 *   4. 动态生成按钮的关闭逻辑用 dataset 标记定位（data-role），不能靠文本匹配（v6.4 高亮不灭根因）
 *   5. SS 原生可能随时插入新面板：新面板报问题时先查它是否在 dock.js 全屏名单外
 */
(function () {
'use strict';

/* v32：悬浮窗半透明 —— CSS 变量 --sd-alpha 驱动停靠栏/子工具浮层背景，
 * 值存 localStorage（默认 0.6），设置页滑条实时改（同步改 dock.css 三处 rgba） */
const SD_ALPHA_KEY = 'sd-alpha';
const SD_ALPHA_DEFAULT = 0.6;
function applySdAlpha(v) {
  const a = Math.min(1, Math.max(0.2, +v || SD_ALPHA_DEFAULT));
  document.documentElement.style.setProperty('--sd-alpha', String(a));
  try { localStorage.setItem(SD_ALPHA_KEY, String(a)); } catch (e) {}
  return a;
}
try { applySdAlpha(localStorage.getItem(SD_ALPHA_KEY) || SD_ALPHA_DEFAULT); } catch (e) { applySdAlpha(SD_ALPHA_DEFAULT); }

/* ===================== 配置区说明 =====================
 * GROUPS：底栏二级分组（ids 为 SS 原按钮 id，收养后功能不变）
 * DOCKS：三个停靠组；menuOptions=顶栏菜单模式，viewOptions=右栏一级分组模式
 * MENU_ORDER：SS #menu 下 .menu-panel 追加顺序（menu.ts append 顺序，SS 升级需核对）
 */

// 等编辑器 UI 装配完成
function waitUI(cb) {
  let n = 0;
  const t = setInterval(() => {
    n++;
    if (document.getElementById('bottom-toolbar') && document.getElementById('right-toolbar')) { clearInterval(t); cb(); }
    else if (n > 300) clearInterval(t);
  }, 200);
}

waitUI(function () {
  const GROUPS = {
    select: { ico:'🎯', name:'选择', ids:['bottom-toolbar-selection-mode','bottom-toolbar-selection-footprint','bottom-toolbar-picker','bottom-toolbar-brush','bottom-toolbar-polygon','bottom-toolbar-eyedropper','bottom-toolbar-sphere-brush'] },
    xform:  { ico:'🔢', name:'变换', ids:['bottom-toolbar-move','bottom-toolbar-rotate','bottom-toolbar-scale'] },
    shape:  { ico:'✂️', name:'裁剪', ids:['bottom-toolbar-sphere','bottom-toolbar-box'] },
    file:   { ico:'📁', name:'文件', ids:[] },   // v1: 菜单按钮代理
    view:   { ico:'👁', name:'视图', ids:['right-toolbar-appearance','right-toolbar-overlays','right-toolbar-orbit-mode','right-toolbar-fly-mode','right-toolbar-frame-selection','right-toolbar-camera-origin','right-toolbar-settings'] },
  };

  const DOCKS = [
    { id:'file', label:'菜单', pos:'left',   groupIds:[], menuOptions:true,   // v39 #4: 菜单栏默认停靠左上角
      extra:[ {id:'bottom-toolbar-undo', ico:'↶', name:'撤销'}, {id:'bottom-toolbar-redo', ico:'↷', name:'重做'} ] },
    { id:'edit', label:'工具', pos:'bottom', groupIds:['xform'], dirBar:true,
      extra:[] },
    { id:'view', label:'视图', pos:'right',  groupIds:[], viewOptions:true,
      extra:[] },   // v33：测量移入「定位」分组面板
    /* v153 老板 12-22：3D 页「角色 / 场景 / 导出」独立成标记分组，默认停靠顶部 */
    { id:'marks', label:'标记分组', collapsedLabel:'标记', pos:'top', groupIds:[], marksDock:true, extra:[] },
  ];

  // v10 分镜工具定位：泼溅专属菜单（文件/选择/帮助）先隐藏，保留编辑；
  // 被隐藏的 .menu-panel 仍留在 #menu 内但无入口可开（pcui-hidden）
  // v23：老板要求顶栏不再放「渲染」分组按钮，TOP_MENUS 置空。
  // 渲染菜单面板本身仍在 #menu 内，只是没有入口（要恢复就把条目加回来）。
  const MENU_ORDER = ['file','open-recent','import-recent','export','edit','selection','render','video-tutorials','help'];
  const TOP_MENUS = [
  ];

  const btnEl = id => document.getElementById(id);
  const allPanels = new Map();
  const docks = [];

  // 通用工具按钮样式类（借 PCUI 按钮外观，dock 自己的容器样式在 dock.css）
  function makeShell(html, cls) {
    const el = document.createElement('div');
    el.className = cls;
    el.innerHTML = html;
    return el;
  }

  // 顶部菜单组需要名称映射（收养的是 label 按钮）
  const MENU_NAMES = ['文件','编辑','选择','渲染','帮助'];

  /* ===================== dock 构建 ===================== */

  // 把 SS 原按钮搬进容器（保事件）；原按钮可能在 #bottom-toolbar 里
  function adopt(id, container) {
    const el = btnEl(id);
    if (!el) return false;
    el.classList.add('sd-adopted');
    container.appendChild(el);
    return true;
  }

  function makeGroupBtn(gid, dock) {
    const g = GROUPS[gid];
    const btn = makeShell(`<span class="sd-ico">${g.ico}</span><span class="sd-name">${g.name}</span><span class="sd-dot"></span>`, 'sd-grp-btn');
    btn.dataset.grp = gid;

    const wrap = makeShell('', 'sd-sub-wrap');
    wrap.dataset.grp = gid;
    g.ids.forEach(id => adopt(id, wrap));
    document.body.appendChild(wrap);
    allPanels.set(gid, wrap);

    btn.onclick = () => toggleGroup(gid, dock);
    return btn;
  }

  function makeExtraBtn(t, dock) {
    const el = btnEl(t.id);
    if (!el) return null;
    el.classList.add('sd-adopted','sd-extra');
    // 撤销/重做原按钮只有图标，加个名字
    if (!el.querySelector('.sd-name') && !el.textContent.trim()) {
      el.insertAdjacentHTML('beforeend', `<span class="sd-name">${t.name}</span>`);
    }
    return el;
  }

  /* v34：保存/返回并入顶部菜单停靠栏。原 pj-bar 固定在屏幕左上角独占一条，
   * 老板要求并进菜单停靠栏。两个按钮带着原事件搬进 dock（紧贴 ≡ 把手右侧），
   * 原 bar 容器隐藏（display:none），syncEditorBar 量到零矩形会自动清掉避让变量；
   * 显隐仍由 body.sd-has-bar 驱动（工程列表页隐藏、编辑页显示）。
   * projects-ui 的初始化与 waitUI 有竞态，用轮询兜底（同 bindToolWatch 模式）。 */
  function adoptProjectButtons(dock) {
    let n = 0;
    const t = setInterval(() => {
      const bar = document.querySelector('.pj-bar');
      if (bar && bar.children.length) {
        clearInterval(t);
        const btns = Array.from(bar.querySelectorAll('.pj-bar-btn'));
        /* v153：角色/场景/导出 三个按钮挪进独立的标记分组，不再挤在菜单组里 */
        const marks = btns.filter(b => b.hasAttribute('data-marks-btn'));
        const rest  = btns.filter(b => !b.hasAttribute('data-marks-btn'));
        const marksDock = document.querySelector('.sd-dock[data-dock="marks"]');
        marks.forEach(b => b.classList.add('sd-adopted', 'sd-pjbtn', 'sd-marks-btn'));
        rest.forEach(b => b.classList.add('sd-adopted', 'sd-pjbtn'));
        if (marksDock) {
          const mh = marksDock.querySelector('.sd-handle');
          marks.slice().reverse().forEach(b => mh.insertAdjacentElement('afterend', b));
        }
        rest.reverse().forEach(b => dock.querySelector('.sd-handle').insertAdjacentElement('afterend', b));
        bar.style.display = 'none';
      } else if (++n > 120) clearInterval(t);
    }, 500);
  }

  /* ===== 导演台组（v9）：SS 源码侧 src/director.ts 提供 window.__director，
   * 通过 'director-state' DOM 事件同步状态；本面板只发命令不解析 GLB ===== */
  const DIR_NAME = '导演台';
  // v12：角色下拉（人物库）+ 动作下拉 + 颜色下拉；删除/添加场景移入面板
  const DIR_PANEL_HTML =
    // v101 MYT-0007：卡组行（选择全局角色卡组，遮罩导出用）
    /* v105：面板卡组按钮移除（入口在编辑页顶栏，老板 12-09 反馈） */
    '<div class="sd-dir-row"><select class="sd-dir-chars" title="角色库"></select>' +
    '<button class="sd-dir-btn" data-act="add" title="在 3D 游标处摆放人偶">🧍</button></div>' +
    '<div class="sd-dir-row"><select class="sd-dir-clips" title="动作"></select>' +
    '<button class="sd-dir-btn" data-act="playpause" title="播放/暂停">⏯</button></div>' +
    '<div class="sd-dir-row"><select class="sd-dir-tints" title="颜色"></select>' +
    '<button class="sd-dir-btn sd-dir-tag" data-act="tagchar" title="角色：把选中人偶改绑到其他角色卡（遮罩导出用）">🎭 角色</button>' +
    '<button class="sd-dir-btn sd-dir-desc" data-act="desc" title="描述：给选中人偶填系统控制参数 / 提示词扩写（随 Marks 导出）；顶部可改人偶名">📝</button></div>' +
    '<div class="sd-dir-row"><button class="sd-dir-btn" data-act="import" title="导入资产（泼溅 / 3D 模型，按后缀自动识别）">📥</button>' +
    '<button class="sd-dir-btn" data-act="delete" title="删除选中对象">🗑</button>' +
    '<button class="sd-dir-btn sd-dir-scene" data-act="scene" data-role="scene-toggle" title="资产列表（人偶/道具/泼溅）">🗂 资产列表</button></div>' +
    '<div class="sd-dir-info">选角色 → 摆放人偶</div>';

  function bindDirectorPanel(panel) {
    const infoEl = panel.querySelector('.sd-dir-info');
    const sel = panel.querySelector('.sd-dir-clips');
    const charSel = panel.querySelector('.sd-dir-chars');
    const tintSel = panel.querySelector('.sd-dir-tints');
    const btns = {};
    panel.querySelectorAll('.sd-dir-btn').forEach(b => { btns[b.dataset.act] = b; });
    const setActive = (act, on) => { if (btns[act]) btns[act].classList.toggle('sd-on', on); };

    // 角色下拉：来自 window.__director.listCharacters()；v31 方块作为模型数据
    // 入选下拉（老板反馈：方块和人偶一样是模型，不该独立按钮）
    function fillChars() {
      const d = window.__director;
      if (!d || charSel.options.length) return;
      d.listCharacters().forEach((c) => {
        const o = document.createElement('option');
        o.value = c.id;
        o.textContent = c.name;
        charSel.appendChild(o);
      });
      charSel.value = d.currentCharId || 'woman';
    }

    // 颜色下拉：与 Blender 导演台同一套七色
    const TINT_LABELS = [['NONE','原色'],['RED','红'],['ORANGE','橙'],['YELLOW','黄'],
                         ['GREEN','绿'],['BLUE','蓝'],['GRAY','灰'],['PURPLE','紫']];
    TINT_LABELS.forEach(([v, n]) => {
      const o = document.createElement('option');
      o.value = v; o.textContent = n;
      tintSel.appendChild(o);
    });

    function fillClips() {
      const d = window.__director;
      if (!d) return;
      const clips = d.listClips();
      const key = clips.map(c => c.index + ':' + c.label).join('|');
      if (sel.dataset.key === key) return;
      sel.dataset.key = key;
      sel.innerHTML = '';
      clips.forEach((c) => {
        const o = document.createElement('option');
        o.value = c.index;
        o.textContent = c.label;
        sel.appendChild(o);
      });
    }

    /* ===== v101 MYT-0007：卡组桥 + 两个选择器 + 人偶按卡改名 ===== */
    // 卡组读写桥：工程粒度 charGroupRef 存 localStorage（快照侧由 projects-ui 并入 state），
    // 数据本体走 CCG 全局卡组库（与音频打标同源）
    const cgKey = () => 'moyutai-scene-cg-' + (window.__sceneProjectName || 'default');
    const __sceneCards = {
      hasGroup() { return !!localStorage.getItem(cgKey()); },
      ref() { return localStorage.getItem(cgKey()) || ''; },
      setRef(gid) { if (gid) localStorage.setItem(cgKey(), gid); else localStorage.removeItem(cgKey()); },
      cards() {
        const ref = this.ref();
        if (!ref || !window.CCG) return [];
        const d = window.CCG.get(ref);
        return (d && d.cards) || [];
      },
      cardById(id) { return this.cards().filter(function (c) { return c.id === id; })[0] || null; }
    };
    window.__sceneCards = __sceneCards;

    function cgName() {
      const ref = __sceneCards.ref();
      if (!ref || !window.CCG) return '';
      const g = window.CCG.list().filter(function (x) { return x.id === ref; })[0];
      return g ? g.name : '';
    }

    // 复用 cardgroups-ui 的 cgm-sheet 样式（该模块加载即注入），只建 DOM
    function makeSheet(title) {
      const mask = document.createElement('div');
      mask.className = 'cgm-sheet open';
      mask.innerHTML =
        '<div class="cgm-mask"></div>' +
        '<div class="cgm-card">' +
        '<div class="cgm-grab"></div>' +
        '<div class="cgm-head"><div class="ttl">' + title + '</div><button class="cgm-x" data-close>✕</button></div>' +
        '<div class="cgm-body"></div>' +
        '</div>';
      document.body.appendChild(mask);
      const closeMe = () => { if (mask.parentNode) mask.parentNode.removeChild(mask); };
      mask.querySelector('.cgm-mask').addEventListener('click', closeMe);
      mask.querySelector('[data-close]').addEventListener('click', closeMe);
      return { mask: mask, body: mask.querySelector('.cgm-body'), closeMe: closeMe };
    }

    // 选全局卡组（TC-601）：列出 CCG.list，点选写 ref
    // v101b：顶栏「选择卡组」复用本选择器（cb 可选：传了则选定后走 cb 而非默认流程）
    window.__openSceneGroupPicker = function (cb) { openGroupPickerDock(cb); };
    function openGroupPickerDock(cb) {
      if (!window.CCG) { showMsg('卡组模块未加载'); return; }
      const sheet = makeSheet('选择角色卡组（3D 场景绑定）');
      const groups = window.CCG.list();
      if (!groups.length) {
        const e0 = document.createElement('div');
        e0.className = 'cgm-empty';
        e0.textContent = '暂无全局卡组。去开始页「🎭 角色卡」创建';
        sheet.body.appendChild(e0);
        return;
      }
      const cur = __sceneCards.ref();
      groups.forEach(function (g) {
        const it = document.createElement('div');
        it.className = 'cg-item';
        if (g.id === cur) it.style.cssText = 'border-color:#7c6cf0;background:rgba(124,108,240,.08)';
        it.innerHTML = '<div class="cg-ico">📚</div>';
        const main = document.createElement('div');
        main.className = 'cg-main';
        main.innerHTML = '<div class="cg-name">' + g.name + '</div>' +
          '<div class="cg-meta"><b>' + ((g.data && g.data.cards) || []).length + '</b> 个角色</div>';
        it.appendChild(main);
        if (g.id === cur) {
          const b = document.createElement('span');
          b.textContent = '✓ 使用中';
          b.style.cssText = 'font-size:12px;color:#9d8fff';
          it.appendChild(b);
        }
        it.addEventListener('click', function () {
          __sceneCards.setRef(g.id);
          refreshCgRow();
          sheet.closeMe();
          if (typeof cb === 'function') cb(g.id, g.name); else showMsg('已选卡组「' + g.name + '」');
        });
        sheet.body.appendChild(it);
      });
    }

    /* ===== v116 MYT-0007：描述面板（迁移视频打标 toggleDescPanel）=====
     * v162 老板 12:32：描述改存 localStorage（关软件重启不丢）；面板加「保存」按钮，「改名」按钮去掉，
     * 未绑卡的名字输入框保留、和描述一起由「保存」提交。
     * 键：绑卡 moyutai-scene-desc-<卡组>:<卡名>；未绑卡 moyutai-scene-desc-free:<工程>:<人偶名> */
    const descKey = (card) => 'moyutai-scene-desc-' + (__sceneCards.ref() || 'none') + ':' + (card.name || '');
    const descFreeKey = (nm) => 'moyutai-scene-desc-free:' + (window.__sceneProjectName || 'default') + ':' + (nm || '');
    /* v162：localStorage 优先，sessionStorage 旧数据兜底（升级不重启时还能读到上版填的） */
    function readOvKey(kk) {
      try {
        const raw = localStorage.getItem(kk) || sessionStorage.getItem(kk);
        return raw ? JSON.parse(raw) : {};
      } catch (e) { return {}; }
    }
    function readDesc(card) { return readOvKey(descKey(card)); }
    function writeDesc(card, patchObj) {
      const d2 = Object.assign(readDesc(card), patchObj);
      const clean = {};
      if (d2.global_desc) clean.global_desc = d2.global_desc;
      if (d2.prompt_extend) clean.prompt_extend = d2.prompt_extend;
      if (Object.keys(clean).length) localStorage.setItem(descKey(card), JSON.stringify(clean));
      else localStorage.removeItem(descKey(card));
      try { sessionStorage.removeItem(descKey(card)); } catch (eRm) { }
    }
    window.__sceneCardDesc = function (card) {
      /* 导出取描述：dock 覆盖层 → 卡字段 → 旧字段名（与 av cGlobalDescOf 同口径） */
      const ov = readDesc(card);
      const gd = (typeof ov.global_desc === 'string' && ov.global_desc) || card.global_desc || card.orig_char_desc || '';
      const pe = (typeof ov.prompt_extend === 'string' && ov.prompt_extend) || card.prompt_extend || card.dest_char_desc || '';
      return { global_desc: gd, prompt_extend: pe };
    };
    function toggleDescDock(puppet, card) {
      const old = document.getElementById('sdTagDescPanel');
      if (old) { if (old.__sdOutside) document.removeEventListener('pointerdown', old.__sdOutside); old.remove(); return; }
      const panel = document.createElement('div');
      panel.className = 'img-tag-desc-panel';
      /* v154 老板 12-23：z-index 400 会被导演台面板（sd-sub-wrap 999）压住，抬到 1250；仍低于全屏层 1300 */
      panel.style.cssText = 'position:fixed;z-index:1250;width:min(78vw,300px);max-height:60vh;overflow-y:auto;background:rgba(24,26,32,0.98);border:1px solid #3a3a3d;border-radius:12px;padding:10px 12px;color:#e6eef9;display:flex;flex-direction:column;gap:6px;box-shadow:0 6px 24px rgba(0,0,0,.6)';
      panel.id = 'sdTagDescPanel';
      /* v156 需求6（老板 21:44 修订）：绑卡人偶锁死卡名（_N 去重）；未绑卡可改名（全工程查重）——v162 起由「保存」统一提交 */
      const nameRow = document.createElement('div');
      nameRow.style.cssText = 'display:flex;gap:6px;align-items:center;margin-bottom:2px';
      let nameInp = null;
      if (puppet.cardId) {
        const lockEl = document.createElement('div');
        lockEl.textContent = '已绑定「' + (card.name || puppet.name) + '」· 名称跟随角色卡（同名 _N 去重），不可改';
        lockEl.style.cssText = 'font-size:11px;color:#8fa3bd;flex:1';
        nameRow.appendChild(lockEl);
      } else {
        nameInp = document.createElement('input');
        nameInp.className = 'img-tag-in';
        nameInp.style.cssText = 'flex:1;background:rgba(255,255,255,0.07);border:1px solid #3a3a3d;border-radius:8px;color:#e6eef9;font-size:12px;padding:6px 8px;width:0;box-sizing:border-box';
        nameInp.placeholder = '人偶名称（全工程不可重名）';
        nameInp.value = puppet.name || '';
        nameRow.appendChild(nameInp);
      }
      panel.appendChild(nameRow);
      const freeMode = !card;
      const descKeyFor = freeMode ? function () { return descFreeKey(puppet.name || ''); } : function () { return descKey(card); };
      const readCur = freeMode ? function () { return readOvKey(descKeyFor()); } : function () { return readDesc(card); };
      const cur = readCur();
      const fields = [];
      const mk = (label, group, field) => {
        /* v160 老板 10:11：未绑卡与绑卡同一套面板（词库下拉 + 自由输入），只有人偶名能否修改的区别 */
        var ttl = document.createElement('div');
        ttl.textContent = label + '（' + (freeMode ? (puppet.name || '未绑卡人偶') : card.name) + '）';
        ttl.dataset.label = label;
        ttl.style.cssText = 'font-size:11px;color:#8fa3bd'; panel.appendChild(ttl);
        /* v160 老板 10:11：未绑卡也渲染词库下拉（卡组词库同一份） */
        const sel = document.createElement('select');
        sel.className = 'img-tagbar-select'; sel.style.cssText = 'background:rgba(255,255,255,0.07);border:1px solid #3a3a3d;border-radius:8px;color:#e6eef9;font-size:12px;padding:4px 6px;max-width:100%;box-sizing:border-box';
        const o0 = document.createElement('option'); o0.value = ''; o0.textContent = '（不填）';
        sel.appendChild(o0);
        let words = [];
        try { var __f = (window.CCG && window.CCG.get(__sceneCards.ref())) || null; words = (window.CC && __f) ? (window.CC.wordsOf(__f, group) || []) : []; } catch (eW) { }
        words.forEach(function (w2) { const o = document.createElement('option'); o.value = w2; o.textContent = w2; sel.appendChild(o); });
        sel.value = cur[field] || '';
        panel.appendChild(sel);
        const inp = document.createElement('input');
        inp.className = 'img-tag-in'; inp.style.cssText = 'background:rgba(255,255,255,0.07);border:1px solid #3a3a3d;border-radius:8px;color:#e6eef9;font-size:12px;padding:6px 8px;width:100%;box-sizing:border-box';
        inp.placeholder = '或自由输入';
        inp.value = cur[field] || '';
        panel.appendChild(inp);
        /* v162：下拉/输入只改草稿，点「保存」才落盘（关闭不点保存＝不留存） */
        sel.addEventListener('change', function () { inp.value = sel.value; });
        inp.addEventListener('input', function () {
          if (sel.value !== inp.value) {
            const hit = Array.prototype.some.call(sel.options, function (o) { return o.value === inp.value; });
            sel.value = hit ? inp.value : '';
          }
        });
        fields.push({ field: field, sel: sel, inp: inp, ttl: ttl, label: label });
      };
      mk('系统控制参数', (window.CC && window.CC.GROUP_GLOBAL) || '全局描述', 'global_desc');
      mk('提示词扩写', (window.CC && window.CC.GROUP_PROMPT) || '提示词扩写', 'prompt_extend');
      /* v162：保存按钮 —— 未绑卡一并提交名字，绑卡只存描述 */
      const saveRow = document.createElement('div');
      saveRow.style.cssText = 'display:flex;justify-content:flex-end;gap:6px;margin-top:2px';
      const saveBtn = document.createElement('button');
      saveBtn.textContent = '保存';
      saveBtn.className = 'sd-desc-save';
      saveBtn.style.cssText = 'background:rgba(124,108,240,0.35);color:#e6eef9;border:1px solid #7c6cf0;border-radius:8px;font-size:12px;padding:6px 14px;white-space:nowrap';
      saveRow.appendChild(saveBtn);
      panel.appendChild(saveRow);
      document.body.appendChild(panel);

      saveBtn.addEventListener('click', function () {
        const d = window.__director;
        const oldName = puppet.name || '';
        let newName = oldName;
        if (nameInp) {
          const nv = (nameInp.value || '').trim();
          if (!nv) { showMsg('名字不能为空'); return; }
          if (nv !== oldName) {
            const dup = (d.puppets || []).filter(function (p) { return p !== puppet && p.name === nv; })[0];
            if (dup) { showMsg('重名：已有「' + nv + '」（' + (dup.cardId ? '绑定卡' : '未绑卡') + '），换一个'); return; }
            puppet.name = nv;
            puppet.entity.name = nv;
            newName = nv;
            console.log('[tagbind] rename via desc panel ' + oldName + ' -> ' + nv);
          }
        }
        const patch = {};
        fields.forEach(function (f) { patch[f.field] = f.inp.value; });
        if (freeMode) {
          const k2 = descFreeKey(newName);
          const clean = {};
          if (patch.global_desc) clean.global_desc = patch.global_desc;
          if (patch.prompt_extend) clean.prompt_extend = patch.prompt_extend;
          if (Object.keys(clean).length) localStorage.setItem(k2, JSON.stringify(clean));
          else localStorage.removeItem(k2);
          if (newName !== oldName) {
            const kOld = descFreeKey(oldName);
            if (kOld !== k2) localStorage.removeItem(kOld);
          }
        } else {
          writeDesc(card, patch);
        }
        fields.forEach(function (f) { f.ttl.textContent = f.label + '（' + (freeMode ? (newName || '未绑卡人偶') : card.name) + '）'; });
        document.dispatchEvent(new CustomEvent('director-state', { detail: { what: 'puppet', info: d.info() } }));
        showMsg(newName !== oldName ? '已保存（并改名「' + oldName + '」→「' + newName + '」）' : '已保存');
        if (window.__renderPuppetList) window.__renderPuppetList();
      });
      /* v156 需求4：聚焦/键盘弹出时按可见视口重定位（采纳 img-ui placeDesc 方案），
       * 否则输入法盖住输入框；不能只在打开时算一次。 */
      /* v156b 老板 23:12 实锤：聚焦后键盘弹出时仍未置顶 —— 补键盘在线检测（visualViewport 高度骤降视为键盘）+ 面板收短 + 多次重试 */
      let kbUp = false;
      let lastVVH = window.visualViewport ? window.visualViewport.height : window.innerHeight;
      function isKeyboardUp() {
        const vv = window.visualViewport;
        if (!vv) return false;
        return (lastVVH - vv.height) > Math.min(160, window.innerHeight * 0.25);
      }
      function placeSdDesc() {
        if (!panel.isConnected) return;
        const vv = window.visualViewport;
        const bottom = vv ? vv.offsetTop + vv.height : window.innerHeight;
        kbUp = isKeyboardUp();
        panel.style.maxHeight = kbUp ? '38vh' : '60vh';
        const w = panel.offsetWidth || 280, h = panel.offsetHeight || 240;
        panel.style.left = Math.max(8, Math.min(rect.left + rect.width / 2 - w / 2, window.innerWidth - w - 8)) + 'px';
        /* 键盘在线：面板顶部直接顶到可视区顶部（输入框一定可见）；否则放按钮上方/下方 */
        let top;
        if (kbUp) top = Math.max(8, (vv ? vv.offsetTop : 0) + 8);
        else {
          top = rect.top - h - 10;
          if (top < 8 || top + h > bottom - 8) top = Math.min(rect.bottom + 10, bottom - h - 8);
        }
        panel.style.top = Math.max(8, Math.min(top, window.innerHeight - Math.min(h, window.innerHeight - 16))) + 'px';
      }
      panel.addEventListener('focusin', function () {
        [80, 250, 500, 900].forEach(function (ms) { setTimeout(placeSdDesc, ms); });
      });
      panel.addEventListener('focusout', function () {
        setTimeout(function () {
          if (!panel.contains(document.activeElement)) { kbUp = false; placeSdDesc(); }
        }, 120);
      });
      if (window.visualViewport) {
        window.visualViewport.addEventListener('resize', function () {
          lastVVH = window.visualViewport.height;
          placeSdDesc();
          setTimeout(placeSdDesc, 120); setTimeout(placeSdDesc, 350);
        });
        window.visualViewport.addEventListener('scroll', placeSdDesc);
      }
      /* v118 老板 08:04：点面板外空旷区域自动关闭（面板内点击不关） */
      setTimeout(function () {
        document.addEventListener('pointerdown', panel.__sdOutside = function (ev) {
          if (!panel.contains(ev.target) && !(ev.target.closest && ev.target.closest('#sdTagDescPanel'))) {
            if (document.getElementById('sdTagDescPanel')) { document.removeEventListener('pointerdown', panel.__sdOutside); panel.remove(); }
          }
        });
      }, 0);
      const r = puppet.entity && puppet.entity._el ? null : null; /* 位置锚定用按钮矩形 */
      const btn = document.querySelector('.sd-dir-desc');
      const rect = btn ? btn.getBoundingClientRect() : { left: window.innerWidth / 2, width: 0, top: window.innerHeight / 2, bottom: window.innerHeight / 2 };
      requestAnimationFrame(function () { placeSdDesc(); });
    }

    // 选角色卡（TC-603）：点卡 → 回调（人偶落地 + 改名在调用方）；v156 需求2：首项「不绑定角色」
    function openCardPickDock(onPick) {
      const cards = __sceneCards.cards();
      if (!cards.length) { showMsg('当前卡组没有角色卡'); return; }
      const sheet = makeSheet('选择角色（人偶名将使用卡名）');
      // v156 老板 21:22：不绑卡也参与遮罩导出，常放道具；首项直摆，命名交给引擎按类型自动去重
      const freeIt = document.createElement('div');
      freeIt.className = 'cg-item';
      freeIt.innerHTML = '<div class="cg-ico">🧩</div>';
      const freeMain = document.createElement('div');
      freeMain.className = 'cg-main';
      freeMain.innerHTML = '<div class="cg-name">不绑定角色（摆放道具/自由人偶）</div>';
      freeIt.appendChild(freeMain);
      freeIt.addEventListener('click', function () { sheet.closeMe(); onPick(null); });
      sheet.body.appendChild(freeIt);
      cards.forEach(function (c) {
        const it = document.createElement('div');
        it.className = 'cg-item';
        it.innerHTML = '<div class="cg-ico">🎭</div>';
        const main = document.createElement('div');
        main.className = 'cg-main';
        main.innerHTML = '<div class="cg-name">' + (c.name || '未命名') + '</div>';
        it.appendChild(main);
        it.addEventListener('click', function () { sheet.closeMe(); onPick(c); });
        sheet.body.appendChild(it);
      });
    }

    /* ===== v156 需求3：缩放 XYZ 面板 =====
     * 点「变换」组缩放按钮时弹交互面板：三轴手填缩放值，逐轴应用；原缩放 gizmo 手势保留。 */
    window.__sdToggleScaleSheet = function () {
      const old = document.getElementById('sdScaleSheet');
      if (old) { old.remove(); return; }
      const d = window.__director;
      const ent = d && d.selectedEntity ? (d.selectedEntity() || {}).entity : null;
      if (!ent || !ent.getLocalScale) { showMsg('先选中一个对象'); return; }
      const cur = ent.getLocalScale();
      const sheet = makeSheet('精确缩放（X / Y / Z）');
      sheet.mask.id = 'sdScaleSheet';
      const row = document.createElement('div');
      row.style.cssText = 'display:flex;gap:8px;align-items:center';
      const ins = {};
      ['X', 'Y', 'Z'].forEach(function (ax) {
        const lab = document.createElement('span');
        lab.textContent = ax;
        lab.style.cssText = 'font-size:13px;color:#8fa3bd;width:14px;text-align:center';
        row.appendChild(lab);
        const inp = document.createElement('input');
        inp.type = 'number';
        inp.step = 'any';
        inp.value = String(Math.round((cur[ax.toLowerCase()] || 1) * 1000) / 1000);
        inp.style.cssText = 'flex:1;background:rgba(255,255,255,0.07);border:1px solid #3a3a3d;border-radius:8px;color:#e6eef9;font-size:14px;padding:8px;width:0';
        row.appendChild(inp);
        ins[ax] = inp;
      });
      sheet.body.appendChild(row);
      const ok = document.createElement('button');
      ok.textContent = '应用缩放';
      ok.style.cssText = 'margin-top:10px;width:100%;background:#7c6cf0;color:#fff;border:0;border-radius:10px;font-size:14px;padding:10px';
      ok.addEventListener('click', function () {
        const nx = parseFloat(ins.X.value), ny = parseFloat(ins.Y.value), nz = parseFloat(ins.Z.value);
        if (!isFinite(nx) || !isFinite(ny) || !isFinite(nz) || nx <= 0 || ny <= 0 || nz <= 0) { showMsg('缩放值必须是正数'); return; }
        try {
          ent.setLocalScale(nx, ny, nz);
          d.scene.forceRender = true;
          sheet.closeMe();
          showMsg('已应用缩放（' + nx + ', ' + ny + ', ' + nz + '）');
        } catch (eS) { showMsg('应用失败：' + eS); }
      });
      sheet.body.appendChild(ok);
      /* 统一缩放快捷键：填一个值应用到三轴 */
      const uni = document.createElement('button');
      uni.textContent = '三轴统一（用 X 的值）';
      uni.style.cssText = 'margin-top:6px;width:100%;background:rgba(255,255,255,0.07);color:#e6eef9;border:1px solid #3a3a3d;border-radius:10px;font-size:13px;padding:8px';
      uni.addEventListener('click', function () {
        const u = parseFloat(ins.X.value);
        if (!isFinite(u) || u <= 0) { showMsg('X 值必须是正数'); return; }
        ins.Y.value = ins.Z.value = ins.X.value;
      });
      sheet.body.appendChild(uni);
    }

    /* v159 老板 08:23：解绑 = 恢复「未绑定状态」——名称按类型自动去重（女人1/方块1…），
     * 不再保留角色卡名（此前保留卡名，老板实锤不对）。全工程查重，取最小可用序号。 */
    function freeTypeNameFor(d, pup) {
      const ch = (d.listCharacters ? d.listCharacters() : []).filter(function (c) { return c.id === pup.charId; })[0];
      const base = (ch && ch.name) || '人偶';
      const mDefault = new RegExp('^' + base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(\\d+)$');
      const taken = {};
      (d.puppets || []).forEach(function (p2) {
        if (p2 === pup) return;
        const n = p2.name || '';
        const m = n.match(/^(.*)_(\d+)$/);
        if (m && m[1] === base) taken[+m[2]] = true;
        else if (n === base) taken[0] = true;
        else {
          const md = n.match(mDefault);
          if (md) taken[+md[1]] = true;
        }
      });
      let ix = 1;
      while (taken[ix]) ix++;
      return base + ix;
    }
    function unbindPuppetName(d, pup) {
      const nn = freeTypeNameFor(d, pup);
      pup.name = nn;
      pup.entity.name = nn;
      return nn;
    }

    // 最新一只人偶按卡名去重改名；同名 → _N 下标（老板定稿：不用不知名后缀）
    function renamePuppetToCard(d, card) {
      const pup = d.puppets[d.puppets.length - 1];
      if (!pup) { showMsg('摆放失败'); return; }
      pup.cardId = card.id;
      const base = card.name || '角色';
      const taken = {};
      d.puppets.forEach(function (p) {
        if (p === pup) return;
        const n = p.name || '';
        const m = n.match(/^(.*)_(\d+)$/);
        if (m && m[1] === base) taken[+m[2]] = true;
        else if (n === base) taken[0] = true;
      });
      let idx = 0;
      while (taken[idx]) idx++;
      const finalName = idx === 0 ? base : base + '_' + idx; console.log('[tagbind] quickpath rename ' + pup.name + ' -> ' + finalName + ' card=' + card.id);
      pup.name = finalName;
      pup.entity.name = finalName;
      document.dispatchEvent(new CustomEvent('director-state', { detail: { what: 'puppet', info: d.info() } }));
      showMsg('已摆放「' + finalName + '」');
    }

    // 已有人偶改绑/解绑（TC-605/TC-621）：选中即弹
    function openRebindSheet() {
      const d = window.__director;
      const pup = d && d.selected ? d.selected : null;
      if (!pup) { showMsg('先选中一只人偶'); return; }
      const sheet = makeSheet('改绑角色 — ' + (pup.name || ''));
      const cards = __sceneCards.cards();
      if (!cards.length) {
        const e1 = document.createElement('div');
        e1.className = 'cgm-empty';
        e1.textContent = '当前卡组没有角色卡';
        sheet.body.appendChild(e1);
      }
      cards.forEach(function (c) {
        const it = document.createElement('div');
        it.className = 'cg-item';
        it.innerHTML = '<div class="cg-ico">🎭</div>';
        const main = document.createElement('div');
        main.className = 'cg-main';
        main.innerHTML = '<div class="cg-name">' + (c.name || '未命名') + '</div>';
        it.appendChild(main);
        it.addEventListener('click', function () {
          pup.cardId = c.id;
          sheet.closeMe();
          document.dispatchEvent(new CustomEvent('director-state', { detail: { what: 'puppet', info: d.info() } }));
          showMsg('已改绑「' + (c.name || '') + '」（原名保留）');
        });
        sheet.body.appendChild(it);
      });
      const ub = document.createElement('div');
      ub.className = 'cg-item';
      ub.innerHTML = '<div class="cg-ico">🚫</div>';
      const um = document.createElement('div');
      um.className = 'cg-main';
      um.innerHTML = '<div class="cg-name">解绑（不再绑定角色卡）</div>';
      ub.appendChild(um);
      ub.addEventListener('click', function () {
        const was = pup.name || '';
        delete pup.cardId;
        /* v159 老板 08:23：解绑后恢复未绑定状态——名称按类型自动去重（女人1/方块1…） */
        const nn2 = unbindPuppetName(d, pup);
        sheet.closeMe();
        document.dispatchEvent(new CustomEvent('director-state', { detail: { what: 'puppet', info: d.info() } }));
        showMsg('已解绑「' + was + '」→ 恢复为「' + nn2 + '」（可自由改名）');
        if (window.__renderPuppetList) window.__renderPuppetList();
      });
      sheet.body.appendChild(ub);
    }

    function refreshCgRow() {
      const nameEl = panel.querySelector('.sd-dir-cg-name');
      if (nameEl) nameEl.textContent = cgName() || '选择卡组';
    }
    panel.__sdRefreshCg = refreshCgRow;
    // v12b：面板打开时立即填充（此前只在 director-state 事件里填，
    // 首次进入导演台、还没任何状态事件 → 角色列表空）
    function refreshAll(preload) {
      fillChars();
      const d = window.__director;
      if (!d) return;
      /* v161：v160 曾在这里把 charSel 设成选中人偶类型并 switchCharacter —— 那会改写 currentCharId，
       * 后续选礼服猫/方块人偶时底部「摆放类型」全被拽成女人（老板 11:34 实锤）。已回退，保持 v156 语义。 */
      if (d.info().loaded) {
        fillClips();
      } else if (preload && typeof d.switchCharacter === 'function') {
        // 打开导演台就预加载当前角色，动作下拉不必等第一次摆放
        d.switchCharacter(d.currentCharId || 'woman');
      }
    }
    panel.__sdRefresh = refreshAll;
    refreshAll();
    refreshCgRow();
    // 模块可能比面板晚就绪：轮询到 __director 出现后立刻灌一次列表
    let bootTries = 0;
    const bootTimer = setInterval(() => {
      if (window.__director) { refreshAll(true); clearInterval(bootTimer); }
      else if (++bootTries > 120) clearInterval(bootTimer);
    }, 100);

    panel.addEventListener('click', (e) => {
      const b = e.target.closest('.sd-dir-btn');
      if (!b) return;
      e.stopPropagation();
      const d = window.__director;
      if (!d) { showMsg('导演台模块未就绪'); return; }
      const act = b.dataset.act;
      if (act === 'add') {
        // v101 MYT-0007 F-01b：已选卡组 → 从卡选角色（人偶名=卡名）；未选 → 提示先选卡组（TC-604 预裁定）
        if (!window.__sceneCards || !window.__sceneCards.hasGroup()) {
          showMsg('先选择角色卡组，再摆放人偶');
          openGroupPickerDock();
        } else {
          openCardPickDock(function (card) {
            const r = d.addPuppet();
            if (!card) {
              /* v156 需求2：不绑卡 —— 人偶按类型自动命名（引擎已做，方块1/女人1…），不进 pendingBinds */
              console.log('[tagbind] addPuppet r=' + r + ' no-card (free)');
              if (r === 'loading') { showMsg('模型资源加载中…（加载完自动摆放）'); return; }
              showMsg('摆放中…（不绑定角色，名称按类型自动去重）');
              return;
            }
            console.log('[tagbind] addPuppet r=' + r + ' card=' + card.id);
            /* v108：引擎 edit.add 走命令队列（异步），addPuppet 返回时新人偶还没 spawn——
             * 快路径同步改名绑到的是上一只（老板 13:38 日志实锤）。统一改为 pendingBinds 队列 + puppet 事件消费 */
            (panel.__sdPendingBinds = panel.__sdPendingBinds || []).push({ id: card.id, name: card.name });
            console.log('[tagbind] queued bind card=' + card.id + ' queue=' + panel.__sdPendingBinds.length);
            if (r === 'loading') {
              showMsg('模型资源加载中…（加载完自动摆放并绑定「' + card.name + '」）');
              return;
            }
            showMsg('摆放中…（将绑定「' + card.name + '」）');
          });
        }
      } else if (act === 'desc') {
        /* v116 MYT-0007：描述按钮 —— 迁移视频打标描述面板（img-ui toggleDescPanel）。
         * 选中人偶 → 绑定卡 → 词库下拉 + 自由输入，按卡覆盖存 sessionStorage（导出时合并进 chars）。 */
        if (!window.__sceneCards || !window.__sceneCards.hasGroup()) {
          showMsg('先选择角色卡组，再填描述');
          openGroupPickerDock();
        } else {
          const selMeta = (d.listPuppets ? d.listPuppets() : []).filter(function (p) { return p.selected; })[0];
          const sel = selMeta ? (d.puppets || []).filter(function (p) { return p.id === selMeta.id; })[0] : null;
          if (!sel) { showMsg('先点选一只人偶'); return; }
          /* v156 修订6：未绑卡人偶也开描述面板（改偶名）；绑卡才带词库区 */
          const card = sel.cardId ? __sceneCards.cardById(sel.cardId) : null;
          if (sel.cardId && !card) { showMsg('人偶绑定的卡不在当前卡组'); return; }
          toggleDescDock(sel, card);
        }
      } else if (act === 'tagchar') {
        // v101b 老板裁定 2：已有人偶改绑（角色打标）。未选人偶先提示
        if (!window.__sceneCards || !window.__sceneCards.hasGroup()) {
          showMsg('先选择角色卡组，再打标角色');
          openGroupPickerDock();
        } else {
          const selMeta = (d.listPuppets ? d.listPuppets() : []).filter(function (p) { return p.selected; })[0];
          const sel = selMeta ? (d.puppets || []).filter(function (p) { return p.id === selMeta.id; })[0] : null;
          if (!sel) { showMsg('先点选一个人偶，再按「角色」'); return; }
          openCardPickDock(function (card) {
            const old = sel.name;
            /* v157 老板 23:59：改绑列表点「不绑定角色」= 解绑（首项 onPick(null)）， previously null.id 直接报错且解不掉 */
            if (!card) {
              if (!sel.cardId) { showMsg('本来就未绑定角色'); return; }
              delete sel.cardId;
              /* v159 老板 08:23：解绑后恢复未绑定状态——名称按类型自动去重（女人1/方块1…） */
              const nn = unbindPuppetName(d, sel);
              document.dispatchEvent(new CustomEvent('director-state', { detail: { what: 'puppet', info: d.info() } }));
              showMsg('已解绑「' + old + '」→ 恢复为「' + nn + '」（可自由改名；仍参与遮罩导出）');
              renderPuppetList();
              return;
            }
            sel.cardId = card.id;
            /* v105：引擎无 renamePuppetToCard——这里直接改名（同新建路径的去重规则） */
            const base = card.name || '角色';
            const taken = {};
            d.puppets.forEach(function (p) {
              if (p === sel) return;
              const n = p.name || '';
              const m = n.match(/^(.*)_(\d+)$/);
              if (m && m[1] === base) taken[+m[2]] = true;
              else if (n === base) taken[0] = true;
            });
            let idx2 = 0;
            while (taken[idx2]) idx2++;
            const finalName = idx2 === 0 ? base : base + '_' + idx2;
            sel.name = finalName;
            sel.entity.name = finalName;
            document.dispatchEvent(new CustomEvent('director-state', { detail: { what: 'puppet', info: d.info() } }));
            if (sel.name === old) showMsg('已打标「' + card.name + '」');
            else showMsg('已打标「' + card.name + '」（人偶已改名：' + finalName + '）');
            renderPuppetList();
          });
        }
      } else if (act === 'move') {
        const r = d.armPlacePuppet();
        showMsg(r === 'loading' ? '人偶资源加载中…' : (r === 'place-puppet' ? '点击画布放置人偶（再点取消）' : '已取消放置'));
      } else if (act === 'import') {
        pickAssets();
      } else if (act === 'delete') {
        const r = d.deleteSelected();
        showMsg(r === 'ok' ? '已删除选中对象（可撤销）' : '没有可删除的对象');
      } else if (act === 'scene') {
        toggleSceneSheet();
      } else if (act === 'cgroup') {
        openGroupPickerDock();
      } else if (act === 'rebind') {
        openRebindSheet();
      } else if (act === 'playpause') {
        const i = d.info();
        if (i.playing) { d.pause(); showMsg('已暂停'); }
        else { d.play(); showMsg('播放中'); }
      }
    });

    sel.addEventListener('change', () => {
      const d = window.__director;
      // v12：换动作不自动播放，停在新动作第一帧
      if (d) { d.setClip(+sel.value); showMsg('已切换到「' + sel.options[sel.selectedIndex].textContent + '」首帧'); }
    });

    charSel.addEventListener('change', () => {
      const d = window.__director;
      if (!d) return;
      const r = d.switchCharacter(charSel.value);
      // v156 需求1：切换模型类型 ≠ 页面刷新对象——它改的是「下次摆放的类型」；
      // 防回弹：记录用户手选值，director-state 回显时不被选中人偶的类型拽回去
      charSel.__sdUserPick = Date.now();
      const nm = charSel.options[charSel.selectedIndex] ? charSel.options[charSel.selectedIndex].textContent : '';
      showMsg(r === 'loading' ? '「' + nm + '」加载中…（加载完摆放的就是它）' : '摆放类型已切换为「' + nm + '」');
    });

    tintSel.addEventListener('change', () => {
      const d = window.__director;
      if (!d) return;
      // v35：方块已是人偶管线，乘法染色直接生效（黄点/导演台联动同理）
      const r = d.setTint(tintSel.value);
      showMsg(r === 'ok' ? '已换色' : '先选中一个人偶');
    });

    document.addEventListener('director-state', (ev) => {
      const info = ev.detail && ev.detail.info;
      if (!info) return;
      /* v108：新建人偶绑定队列消费（引擎 spawn 异步，puppet 事件时新人偶已入列）
       * 规则：取 id 最大且无 cardId 的人偶（刚 spawn 的那只是 id 最大）；恢复工程的人偶自带 cardId 不会误绑 */
      if (ev.detail && ev.detail.what === 'puppet' && panel.__sdPendingBinds && panel.__sdPendingBinds.length && window.__director) {
        const dd = window.__director;
        const maxId = dd.puppets.reduce(function (m, p) { return Math.max(m, p.id); }, -1);
        const pup = dd.puppets.filter(function (p) { return p.id === maxId && !p.cardId; })[0];
        const card = pup && panel.__sdPendingBinds.shift();
        console.log('[tagbind] consume queue card=' + (card && card.id) + ' pup=' + (pup && pup.name) + ' maxId=' + maxId);
        if (pup && card && !pup.cardId) {
          pup.cardId = card.id;
          const base = card.name || '角色';
          const taken = {};
          dd.puppets.forEach(function (p) {
            if (p === pup) return;
            const n2 = p.name || '';
            const m2 = n2.match(/^(.*)_(\d+)$/);
            if (m2 && m2[1] === base) taken[+m2[2]] = true;
            else if (n2 === base) taken[0] = true;
          });
          let ix = 0;
          while (taken[ix]) ix++;
          const fname = ix === 0 ? base : base + '_' + ix;
          pup.name = fname;
          pup.entity.name = fname;
          console.log('[tagbind] bound ' + fname + ' card=' + card.id);
          /* v109：循环染色（老板 14:49 裁定）——在场人偶下标对七色取余，NONE 不参与 */
          const TINT_CYCLE = ['RED', 'ORANGE', 'YELLOW', 'GREEN', 'BLUE', 'GRAY', 'PURPLE'];
          const tintIdx = dd.puppets.indexOf(pup) % TINT_CYCLE.length;
          const autoTint = TINT_CYCLE[tintIdx];
          try { if (dd.setTintById(pup.id, autoTint) === 'ok') pup.tint = autoTint; } catch (e2) { console.log('[tagbind] tint fail ' + e2); }
          console.log('[tagbind] auto tint ' + autoTint + ' idx=' + tintIdx);
          showMsg('已摆放并绑定「' + fname + '」（自动颜色：' + autoTint + '）');
          if (window.__renderPuppetList) window.__renderPuppetList();
        } else if (card) {
          /* 事件不是新增人偶（如删除/恢复触发），把卡塞回去等下一次 */
          panel.__sdPendingBinds.unshift(card);
        }
      }
      /* v156 需求2：不绑卡人偶按类型自动去重命名（方块1/女人1…，删后重摆不跳号）。
       * 引擎默认名 = 类型名+递增id（会跳号），这里对「刚 spawn 的无卡人偶」重算最小可用序号。 */
      if (ev.detail && ev.detail.what === 'puppet' && window.__director && !panel.__sdRenaming) {
        const dd = window.__director;
        const maxId2 = dd.puppets.reduce(function (m, p) { return Math.max(m, p.id); }, -1);
        const pup2 = dd.puppets.filter(function (p) { return p.id === maxId2 && !p.cardId; })[0];
        if (pup2) {
          const ch = (dd.listCharacters ? dd.listCharacters() : []).filter(function (c) { return c.id === pup2.charId; })[0];
          const base2 = (ch && ch.name) || '人偶';
          const mDefault = new RegExp('^' + base2.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(\\d+)$');
          if (mDefault.test(pup2.name || '')) {
            const taken2 = {};
            dd.puppets.forEach(function (p) {
              if (p === pup2) return;
              const n3 = p.name || '';
              const m3 = n3.match(/^(.*)_(\d+)$/);
              if (m3 && m3[1] === base2) taken2[+m3[2]] = true;
              else if (n3 === base2) taken2[0] = true;
              else if (mDefault.test(n3)) taken2[+n3.match(mDefault)[1]] = true;
            });
            let ix2 = 1;
            while (taken2[ix2]) ix2++;
            const fname2 = base2 + ix2;
            if (fname2 !== pup2.name) {
              console.log('[tagbind] free rename ' + pup2.name + ' -> ' + fname2);
              panel.__sdRenaming = true;
              pup2.name = fname2;
              pup2.entity.name = fname2;
              panel.__sdRenaming = false;
            }
          }
        }
      }
      fillChars();
      if (info.loaded) fillClips();
      if (typeof info.clip === 'number' && info.clip >= 0) sel.value = String(info.clip);
      // v156 需求1：回显不拽回——选中人偶类型 ≠ 当前摆放类型时，下拉保持摆放类型；
      // 且用户 3 秒内手选过就完全不覆盖（真机上事件一来下拉回弹的老板实锤）
      if (info.selectedCharId) {
        /* v156a 真机修复：这层作用域没有 d（restoreProject 恢复时 spawn/setClip/setTintById 事件直接打炸） */
        const d = window.__director;
        if (d) {
          const ccid = d.currentCharId || null;
          const userPicked = charSel.__sdUserPick && (Date.now() - charSel.__sdUserPick < 3000);
          if (!userPicked) charSel.value = (ccid && info.selectedCharId !== ccid) ? ccid : info.selectedCharId;
        }
      }
      if (info.selectedTint) tintSel.value = info.selectedTint;
      setActive('move', info.mode === 'place-puppet');
      // v11 底栏导演台动作按钮的 armed 高亮同步（选择/游标）
      document.querySelectorAll('.sd-dir-act[data-act="cursor"]').forEach(x => {
        x.classList.toggle('sd-active', info.mode === 'place-cursor');
      });
      if (info.hasPuppet && info.selectedName) {
        infoEl.textContent = `${info.selectedName} · ${info.clipLabel || '无动作'} ${info.playing ? '▶' : '⏸'} · 摆放类型：${(charSel.options[charSel.selectedIndex] || {}).textContent || '?'}`;
      } else {
        const nm2 = (charSel.options[charSel.selectedIndex] || {}).textContent || '?';
        infoEl.textContent = '选角色 → 摆放人偶 · 摆放类型：' + nm2;
      }
    });
  }

  /* v38 相机面板区：渲染结果预览层 + 视口组（全局相机实时参数）+ 机位组（每机位独立裁剪/焦距）。
   * 机位数据在导演台里（window.__director.shots），这里只做展示与调用。
   */

  /* 渲染结果预览层。
   * 三个动作都走原生：WebView 会静默忽略 <a download>，长按我们自己的浮层
   * 也不会弹系统保存菜单。
   *   保存到相册 → SaveImage.save   （直接进 Pictures/摸鱼台）
   *   另存为     → SaveImage.saveAs （系统文件选择器，用户挑目录）
   *   分享       → SaveImage.share  （系统分享面板）
   */
  function nativeImageApi() {
    var cap = window.Capacitor;
    return (cap && cap.Plugins && cap.Plugins.SaveImage) || null;
  }

  async function callNativeImage(method, r) {
    var api = nativeImageApi();
    if (!api) return { ok: false, reason: "no-native" };
    try {
      const res = await api[method]({
        data: r.dataUrl,
        filename: r.name || "shot.png"
      });
      return { ok: true, res: res || {}, name: (res && res.name) || r.name };
    } catch (e) {
      const detail = (e && (e.message || e.errorMessage)) || String(e);
      // 用户在系统选择器里按了取消：不是错误，别用红字吓人
      if (/cancelled|canceled/i.test(detail)) return { ok: false, cancelled: true };
      return { ok: false, reason: "failed", detail: detail };
    }
  }

  function showShotPreview(r) {
    var old = document.getElementById("sd-shot-preview");
    if (old) old.remove();
    var layer = document.createElement("div");
    layer.id = "sd-shot-preview";
    var img = document.createElement("img");
    img.src = r.dataUrl;
    img.alt = r.name || "机位照片";

    var bar = document.createElement("div");
    bar.className = "sd-shot-bar";
    var tip = document.createElement("span");
    tip.className = "sd-shot-tip";
    tip.textContent = r.name || "照片";

    var btnSave = document.createElement("button");
    btnSave.className = "sd-shot-save";
    btnSave.textContent = "保存到相册";

    var btnSaveAs = document.createElement("button");
    btnSaveAs.className = "sd-shot-saveas";
    btnSaveAs.textContent = "另存为";

    var btnShare = document.createElement("button");
    btnShare.className = "sd-shot-share";
    btnShare.textContent = "分享";

    var btnClose = document.createElement("button");
    btnClose.className = "sd-shot-close";
    btnClose.textContent = "关闭";
    btnClose.onclick = function(ev){ ev.stopPropagation(); layer.remove(); };

    var guard = async function(btn, busyText, okText, failText, method, after) {
      var api = nativeImageApi();
      if (!api) { showMsg("当前环境不支持（仅在 APK 内可用）"); return; }
      btn.disabled = true;
      var label = btn.textContent;
      btn.textContent = busyText;
      const out = await callNativeImage(method, r);
      btn.disabled = false;
      if (out.ok) {
        btn.textContent = okText;
        if (after) after(out);
      } else if (out.cancelled) {
        btn.textContent = label;
        showMsg("已取消");
      } else {
        btn.textContent = label;
        showMsg(failText + "：" + (out.detail || out.reason || "未知"));
      }
    };

    btnSave.onclick = function(ev){
      ev.stopPropagation();
      guard(btnSave, "保存中…", "✓ 已存相册", "保存失败", "save", function(out){
        showMsg("已保存到相册：Pictures/摸鱼台/" + out.name);
      });
    };

    btnSaveAs.onclick = function(ev){
      ev.stopPropagation();
      guard(btnSaveAs, "选择位置…", "✓ 已另存", "另存失败", "saveAs", function(out){
        showMsg("已另存为：" + out.name);
      });
    };

    btnShare.onclick = function(ev){
      ev.stopPropagation();
      guard(btnShare, "打开分享…", "✓ 已分享", "分享失败", "share", function(){
        showMsg("已交给系统分享面板");
      });
    };

    var actions = document.createElement("div");
    actions.className = "sd-shot-actions";
    actions.appendChild(btnSave);
    actions.appendChild(btnSaveAs);
    actions.appendChild(btnShare);
    actions.appendChild(btnClose);

    bar.appendChild(tip);
    bar.appendChild(actions);
    layer.appendChild(img);
    layer.appendChild(bar);
    layer.addEventListener("pointerdown", function(ev){ ev.stopPropagation(); });
    document.body.appendChild(layer);
    return layer;
  }

/* v39 面板代码：按老板 2026-11-01 八条反馈重写（整文件重写规矩）
 * #2 注释置顶/模式钮其下 #3 双击编辑+按住拖动 #5 机位视角模式 #7 三轴步进旋转
 */

  /* ----- v40 通用：数值块（双击就地编辑 + 双击长按拖动粗调） -----
   * #3 防误触：单击不触发；第一击只记时；双击（两击 <320ms）第二击快速松手 → 就地编辑；
   * 第二击按住 ≥260ms → 拖动模式（起算点重锚，避免跳值），松手生效。
   * 单击长按不再触发拖动（老板 v40 反馈：必须双击长按才起效）。
   * pointercancel 按松手处理（真机快速点按常被系统判成滚动而改发 cancel，v5 教训）。
   * v41：touch-action 改 pan-y，上下滑动放行给面板（老板 v41 反馈：数值框不能挡滚动）——
   * 指针捕获推迟到拖动武装时才加；武装后 touchmove preventDefault 锁滚动；
   * 纵向位移 >10px 的取消视为滚动面板，不算第二击。
   */
  function bindDragVal(el, cfg) {
    var startX = 0, startY = 0, startV = 0, dragging = false, armed = false, last = 0, moved = 0, movedY = 0;
    var holdTimer = 0, lastTap = 0, lastX = 0;
    var inp = el.querySelector(".sd-dv-in");
    el.addEventListener("pointerdown", function (e) {
      if (el.__editing) return;
      startX = e.clientX; startY = e.clientY; startV = cfg.get(); lastX = e.clientX;
      dragging = true; armed = false; moved = 0; movedY = 0;
      // v41：down 不再捕获指针（否则整块吃掉面板滚动）；武装时才捕获
      if (Date.now() - lastTap >= 320) return;
      clearTimeout(holdTimer);
      holdTimer = setTimeout(function () {
        if (!dragging || el.__editing) return;
        armed = true;
        startX = lastX; startV = cfg.get();          // 从按住点起算，避免跳值
        try { el.setPointerCapture(e.pointerId); } catch (err) {}
        el.classList.add("sd-dv-drag");
        try { if (navigator.vibrate) navigator.vibrate(20); } catch (err) {}
      }, 260);
    });
    el.addEventListener("pointermove", function (e) {
      if (!dragging || el.__editing) return;
      moved = Math.max(moved, Math.abs(e.clientX - startX));
      movedY = Math.max(movedY, Math.abs(e.clientY - startY));
      lastX = e.clientX;
      if (!armed) return;
      var v = cfg.map(e.clientX - startX, startV);
      v = Math.max(cfg.min, Math.min(cfg.max, v));
      cfg.set(v); last = v; cfg.render();
      e.preventDefault();
    });
    // v41：武装后锁滚动（touch-action 在手势开始时已定，中途只能 preventDefault）
    el.addEventListener("touchmove", function (e) {
      if (dragging && armed) e.preventDefault();
    }, { passive: false });
    var up = function () {
      if (!dragging) return;
      clearTimeout(holdTimer);
      dragging = false; el.classList.remove("sd-dv-drag");
      if (armed) {
        if (moved > 2) cfg.commit(last);             // 拖过才提交；原地按住不动 = 无变化
      } else if (movedY > 10) {
        lastTap = 0;                                  // v41：纵向滑动 = 滚动面板，不算点击
      } else {
        var t = Date.now();
        if (t - lastTap < 320) startEdit();          // 第二击快速松手 → 编辑
        else lastTap = t;                            // 第一击：记时，等第二击
      }
      armed = false;
    };
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    el.addEventListener("pointerleave", function () {
      // v41：未武装时滑出控件（无指针捕获）按放弃处理，避免残留计时误开编辑
      if (dragging && !armed) { clearTimeout(holdTimer); dragging = false; lastTap = 0; }
    });
    function startEdit() {
      clearTimeout(holdTimer);
      dragging = false; armed = false; el.classList.remove("sd-dv-drag");
      el.__editing = true; el.classList.add("sd-dv-edit");
      inp.value = String(Math.round(cfg.get() * 100) / 100);
      setTimeout(function () { inp.focus(); try { inp.select(); } catch (e) {} }, 40);
    }
    inp.addEventListener("keydown", function (e) {
      if (e.key === "Enter") { e.preventDefault(); inp.blur(); }
    });
    inp.addEventListener("blur", function () {
      if (!el.__editing) return;
      el.__editing = false; el.classList.remove("sd-dv-edit");
      var raw = inp.value.trim(), v = Number(raw);
      if (raw === "" || !isFinite(v)) { showMsg("数值无效，已还原"); cfg.render(); return; }
      v = Math.max(cfg.min, Math.min(cfg.max, v));
      cfg.set(v); cfg.render(); cfg.commit(v);
    });
  }
  const DV_CLIP_MAP = (dx, v) => v + (dx / 120) * (2 * v);   // ±2×按下值走满 120px
  const DV_FOCAL_MAP = (dx, v) => v + dx * 2;                // 焦距 1px≈2mm（1–500mm）
  const dvHtml = (id, label, en, cls, rng) =>
    '<span class="sd-dv ' + cls + '" id="' + id + '">' +
      '<span class="sd-dv-t">' + label + ' ' + en + '</span>' +
      '<b class="sd-dv-v"></b>' +
      '<input class="sd-dv-in" type="number" inputmode="decimal" step="any">' +
      (rng ? '<span class="sd-dv-r">' + rng + '</span>' : '') +
    '</span>';
  const f2s = n => (Math.round(n * 100) / 100).toString();
  const f1s = n => (Math.round(n * 10) / 10).toString();
  const shotYawOf = (rec) => {
    const dx = rec.target[0] - rec.pos[0], dz = rec.target[2] - rec.pos[2];
    if (Math.hypot(dx, dz) < 1e-6) return 0;
    return Math.atan2(dx, dz) * 180 / Math.PI;
  };
  const shotPitchOf = (rec) => {
    const dx = rec.target[0] - rec.pos[0], dy = rec.target[1] - rec.pos[1], dz = rec.target[2] - rec.pos[2];
    return Math.atan2(dy, Math.hypot(dx, dz)) * 180 / Math.PI;
  };
  const dvBusy = (els) => els.some(el => el && (el.__editing || el.classList.contains("sd-dv-drag")));

  /* ----- v39 视口组：#2 注释置顶，模式四钮在其下 ----- */
  function buildViewportPanel(wrap) {
    wrap.classList.add("sd-dir-panel", "sd-vp-panel");
    wrap.innerHTML =
      '<div class="sd-dir-hint">轨道 = 绕目标转 · 飞行 = 第一人称 · 框选 = 聚焦选中物 · 回原点 = 重置视角</div>' +
      '<div class="sd-dir-row sd-vp-modes"></div>' +
      '<div class="sd-dir-row sd-vp-navrow">' +
        '<span class="sd-dv-lab">视图</span>' +
        '<button class="sd-dir-btn sd-nav-btn on" data-navmode="game" title="游戏模式：缩放速率恒定，缩放/步进范围按场景大小自适应">游戏</button>' +
        '<button class="sd-dir-btn sd-nav-btn" data-navmode="model" title="建模模式：原始 SuperSplat 手感，缩放越近越细（适合精修）">建模</button>' +
      '</div>' +
      '<div class="sd-dir-row sd-vp-cliprow">' +
        '<span class="sd-dv-lab">裁剪</span>' +
        '<span class="sd-pill" data-vp="state">自动</span>' +
        dvHtml("vp-near", "近", "NEAR", "sd-dv-near") +
        dvHtml("vp-far", "远", "FAR", "sd-dv-far") +
      '</div>' +
      '<div class="sd-dir-row sd-vp-cliprow">' +
        '<span class="sd-dv-lab">焦距</span>' +
        dvHtml("vp-foc", "焦距", "FOCAL", "sd-dv-foc", "1 – 500") +
      '</div>' +
      '<div class="sd-dir-hint">双击数值输入精确值；双击后第二击按住拖动粗调，松手生效（改动可撤销）；上下滑动不误触</div>' +
      '<div class="sd-dir-row">' +
        '<button class="sd-dir-btn sd-shot-btn" data-vp="restore" title="裁剪回自动 + 焦距回 50mm">↺ 恢复默认</button>' +
      '</div>' +
      '<div class="sd-sect">场景步进（游戏模式下自动跟随场景大小）</div>' +
      '<div class="sd-dir-row sd-vp-steprow">' +
        '<span class="sd-dv-lab">步进</span>' +
        '<input class="sd-num sd-nav-step" type="number" step="0.01" min="0.001" value="0.1" title="方向键每次点按的移动距离（米）">' +
        '<span class="sd-dv-lab">米/次</span>' +
        '<button class="sd-dir-btn sd-shot-btn sd-shot-mini" data-navstep="reset" title="按当前场景大小重算步进值">↺</button>' +
      '</div>' +
      '<div class="sd-dir-hint" data-vp="navhint">场景半径 —</div>' +
      /* v154：参数只读区默认折叠（面板太高，一屏放不下）；元素仍在 DOM，轮询读取不受影响 */
      '<details class="sd-more"><summary class="sd-sect">参数（只读 · 实时）</summary>' +
        '<div class="sd-kv"><span class="sd-dv-lab">位置</span><span class="sd-kv-v" data-vp="pos"></span></div>' +
        '<div class="sd-kv"><span class="sd-dv-lab">方向</span><span class="sd-kv-v" data-vp="tgt"></span></div>' +
        '<div class="sd-kv"><span class="sd-dv-lab">旋转角</span><span class="sd-kv-v" data-vp="rot"></span></div>' +
      '</details>';

    const q = s => wrap.querySelector(s);
    const vp = { auto: true, near: 0.1, far: 1000, focal: 50 };
    const elNear = q("#vp-near"), elFar = q("#vp-far"), elFoc = q("#vp-foc");

    function vpRender() {
      elNear.querySelector(".sd-dv-v").textContent = f2s(vp.near);
      elFar.querySelector(".sd-dv-v").textContent = f1s(vp.far);
      elFoc.querySelector(".sd-dv-v").textContent = Math.round(vp.focal) + " mm";
      const st = q('[data-vp="state"]');
      st.textContent = vp.auto ? "自动" : "手动";
      st.className = "sd-pill" + (vp.auto ? "" : " sd-pill-manual");
    }
    function vpInfo() {
      const d = window.__director;
      if (!d || !d.getViewportInfo) return;
      const vi = d.getViewportInfo();
      q('[data-vp="pos"]').textContent = vi.pos.map(f2s).join(", ");
      q('[data-vp="tgt"]').textContent = vi.target.map(f2s).join(", ");
      const roll = vi.roll || 0;
      q('[data-vp="rot"]').textContent = f1s(vi.yaw) + "° / " + (vi.pitch >= 0 ? "+" : "") + f1s(vi.pitch) + "° / " + (roll >= 0 ? "+" : "") + f1s(roll) + "°";
      if (dvBusy([elNear, elFar, elFoc])) return;   // 拖动/编辑中不动数值
      vp.focal = vi.focal;
      const cr = vi.clip;
      if (cr && cr.enabled) { vp.auto = false; vp.near = cr.near; vp.far = cr.far; }
      else { vp.auto = true; vp.near = cr.near; vp.far = cr.far; }
      vpRender();
    }
    const vpSetClip = () => {
      const d = window.__director;
      if (!d || !d.setClipRange) return;
      const near = Math.max(0.01, vp.near);
      const far = Math.max(near * 2, vp.far);
      vp.near = near; vp.far = far;
      d.setClipRange({ enabled: true, near: near, far: far });
      vp.auto = false;
    };
    bindDragVal(elNear, {
      get: () => vp.near, set: v => { vp.near = v; }, map: DV_CLIP_MAP, min: 0.01, max: 1e9, render: vpRender,
      commit: v => { vpSetClip(); vpRender(); showMsg("已生效：近 = " + v.toFixed(2) + "（可撤销）"); }
    });
    bindDragVal(elFar, {
      get: () => vp.far, set: v => { vp.far = v; }, map: DV_CLIP_MAP, min: 0.1, max: 1e9, render: vpRender,
      commit: () => { vpSetClip(); vpRender(); showMsg("已生效：远 = " + vp.far.toFixed(1) + "（可撤销）"); }
    });
    bindDragVal(elFoc, {
      get: () => vp.focal, set: v => { vp.focal = v; }, map: DV_FOCAL_MAP, min: 1, max: 500, render: vpRender,
      commit: v => {
        const d = window.__director;
        if (d && d.setViewportFocal) d.setViewportFocal(v);
        showMsg("已生效：焦距 = " + Math.round(v) + " mm（可撤销）");
      }
    });
    const bRestore = q('[data-vp="restore"]');
    if (bRestore) bRestore.onclick = (e) => {
      e.stopPropagation();
      const d = window.__director;
      if (!d || !d.setClipRange) { showMsg("导演台模块未就绪"); return; }
      if (d.getShotViewId && d.getShotViewId()) { showMsg("机位视角模式中：机位参数用机位组的「恢复默认」"); return; }
      d.setClipRange({ enabled: false });
      if (d.setViewportFocal) d.setViewportFocal(50);
      vp.auto = true; vp.focal = 50;
      vpInfo(); vpRender();
      showMsg("已恢复默认视口：自动裁剪 + 焦距 50mm");
    };
    /* ----- v48d 视图导航模式（游戏 / 建模）+ 场景自适应步进 -----
     *
     * 游戏模式（默认）：双指缩放速率恒定，缩放上下限按场景大小自适应，适合粗搭。
     * 建模模式：完全等于 SuperSplat 原本手感（几何缩放 + 绝对上下限），适合精修。
     *
     * 模式与步进都存 localStorage（全局偏好），不进工程文件 ——
     * 这是使用习惯，不是场景属性。换工程还得重设会很烦。 */
    const NAV_MODE_KEY = "moyutai.navMode";
    const NAV_STEP_KEY = "moyutai.navStep";
    const NAV_STEP_USER_KEY = "moyutai.navStepUser";

    const navStepIn = q(".sd-nav-step");
    const navHint = q('[data-vp="navhint"]');

    function navLsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
    function navLsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }

    function navPaintMode(mode) {
      wrap.querySelectorAll(".sd-nav-btn").forEach(b => {
        b.classList.toggle("on", b.dataset.navmode === mode);
      });
    }

    // 场景变化后刷新步进：只有用户没手动设过才覆盖
    function navRefreshStep() {
      const d = window.__director;
      if (!d || !d.getNavMetrics) return;
      const m = d.getNavMetrics();
      if (!m) return;
      const userSet = navLsGet(NAV_STEP_USER_KEY) === "1";
      if (!userSet && navStepIn && m.suggestedStep > 0) {
        navStepIn.value = String(m.suggestedStep);
        navLsSet(NAV_STEP_KEY, String(m.suggestedStep));
      }
      if (navHint) {
        const r = m.sceneRadius;
        // R 是包围盒半对角线；步进 = R/25 吸附到 1-2-5
        navHint.textContent = "场景半径 " + (r >= 10 ? r.toFixed(0) : r.toFixed(1)) +
          " · 自适应步进 " + m.suggestedStep + (userSet ? "（已手动设定）" : "");
      }
    }

    // 启动时把持久化的偏好推到引擎。
    // 注意：面板在 dock 初始化时就构建，此时 __director 往往还没注册；
    // 直接拿会拿到 undefined 就永久失效，所以必须重试到就绪。
    (function navBoot(attempt) {
      attempt = attempt || 0;
      const d = window.__director;
      if (!d || !d.setNavMode) {
        if (attempt < 120) setTimeout(() => navBoot(attempt + 1), 250);
        return;
      }
      const savedMode = navLsGet(NAV_MODE_KEY);
      const mode = savedMode === "model" ? "model" : "game";
      d.setNavMode(mode);
      navPaintMode(mode);
      const savedStep = parseFloat(navLsGet(NAV_STEP_KEY) || "");
      if (navStepIn && isFinite(savedStep) && savedStep > 0) navStepIn.value = String(savedStep);
      navRefreshStep();
    })();

    wrap.querySelectorAll(".sd-nav-btn").forEach(b => {
      b.onclick = (e) => {
        e.stopPropagation();
        const d = window.__director;
        const mode = b.dataset.navmode === "model" ? "model" : "game";
        if (d && d.setNavMode) d.setNavMode(mode);
        navPaintMode(mode);
        navLsSet(NAV_MODE_KEY, mode);
        navRefreshStep();
        showMsg(mode === "game"
          ? "游戏模式：缩放速率恒定，范围按场景自适应"
          : "建模模式：原始手感，缩放越近越细（适合精修）");
      };
    });

    if (navStepIn) {
      // 手动改就锁定，不再被场景刷新覆盖
      const onStepEdit = () => {
        const v = parseFloat(navStepIn.value);
        if (!isFinite(v) || v <= 0) return;
        navLsSet(NAV_STEP_KEY, String(v));
        navLsSet(NAV_STEP_USER_KEY, "1");
        navRefreshStep();
      };
      navStepIn.addEventListener("change", onStepEdit);
      navStepIn.addEventListener("blur", onStepEdit);
    }

    const bNavReset = q('[data-navstep="reset"]');
    if (bNavReset) bNavReset.onclick = (e) => {
      e.stopPropagation();
      // 清掉手动标记 → 回到自动跟随
      try { localStorage.removeItem(NAV_STEP_USER_KEY); } catch (err) {}
      navRefreshStep();
      showMsg("步进已按当前场景重算：" + (navStepIn ? navStepIn.value : "?") + " 米/次");
    };

    // 引擎在包围盒变化时会派发 camera.navMetrics；dock 侧轮询兼作兵底
    // （放人偶/道具/导入模型都会改 bound，这里跟着刷就对了）
    let navTick = 0;
    setInterval(() => {
      if (!wrap.classList.contains("sd-open")) return;
      navTick++;
      if (navTick % 3 === 0) navRefreshStep();
    }, 1000);

    setInterval(() => { if (wrap.classList.contains("sd-open")) vpInfo(); }, 300);
    wrap.__sdRefresh = () => { vpInfo(); };
    vpInfo();
    return wrap.querySelector(".sd-vp-modes");   // SS 模式按钮收养位
  }
  /* ----- v39 机位组：#5 机位视角模式（查看↔退出、实时生效、恢复默认=进入时参数、
   * 退出保存+还原视口）+ #7 三轴步进旋转（水平/俯仰/倾斜 ±，默认 3°）----- */
  function buildShotPanel(wrap) {
    wrap.classList.add("sd-dir-panel", "sd-shot-panel");
    wrap.innerHTML =
      '<div class="sd-view-banner" data-shot="viewbanner" hidden>🎬 机位模式：<b data-shot="viewname"></b> · 调整即时生效</div>' +
      /* v154：改名行置顶（老板 12-23：键盘弹出后底部输入框会被挡住） */
      '<div class="sd-dir-row sd-shot-edit-row" hidden>' +
        '<input class="sd-shot-edit" type="text" maxlength="50" placeholder="机位名称">' +
        '<button class="sd-dir-btn sd-shot-btn sd-shot-mini" data-shot="rename-ok" title="确定">✓</button>' +
        '<button class="sd-dir-btn sd-shot-btn sd-shot-mini" data-shot="rename-no" title="取消">✕</button>' +
      '</div>' +
      '<div class="sd-dir-row sd-shot-pick-row">' +
        '<select class="sd-shot-list" title="机位列表"></select>' +
        '<button class="sd-dir-btn sd-shot-btn sd-shot-mini" data-shot="rename" title="重命名选中的机位">✏️</button>' +
        '<button class="sd-dir-btn sd-shot-btn sd-shot-mini" data-shot="add" title="新增机位：记录当前视角（含裁剪/焦距）">＋</button>' +
      '</div>' +
      '<div class="sd-dir-row">' +
        '<button class="sd-dir-btn sd-shot-btn" data-shot="goto" title="进入该机位视角（已有其他机位视图会先退出并保存，再点退出）">👁 查看</button>' +
        '<button class="sd-dir-btn sd-shot-btn" data-shot="render" title="渲染照片：按所选画幅从机位出 PNG">📷 渲染</button>' +
      '</div>' +
      '<div class="sd-dir-row">' +
        '<button class="sd-dir-btn sd-shot-btn" data-shot="relocate" title="重定位：把选中的机位移到当前视角（含裁剪/焦距）">📍 重定位</button>' +
        '<button class="sd-dir-btn sd-shot-btn" data-shot="remove" title="移除选中的机位">－ 移除</button>' +
      '</div>' +
      '<div class="sd-dir-row sd-vp-cliprow">' +
        '<span class="sd-dv-lab">画幅</span>' +
        '<select class="sd-aspect-list" data-shot="aspect" title="照片画幅：视角里的白框即照片范围，白框外不会进照片">' +
          '<option value="21:9">21:9 超宽</option>' +
          '<option value="16:9">16:9 宽屏</option>' +
          '<option value="4:3">4:3</option>' +
          '<option value="1:1">1:1 方形</option>' +
          '<option value="3:4">3:4 竖版</option>' +
          '<option value="9:16">9:16 竖屏</option>' +
          '<option value="9:21">9:21 超竖</option>' +
        '</select>' +
      '</div>' +
      '<div class="sd-dir-row sd-vp-cliprow">' +
        '<span class="sd-dv-lab">裁剪</span>' +
        dvHtml("sv-near", "近", "NEAR", "sd-dv-near") +
        dvHtml("sv-far", "远", "FAR", "sd-dv-far") +
      '</div>' +
      '<div class="sd-dir-row sd-vp-cliprow">' +
        '<span class="sd-dv-lab">焦距</span>' +
        dvHtml("sv-foc", "焦距", "FOCAL", "sd-dv-foc", "1 – 500") +
      '</div>' +
      '<div class="sd-dir-hint" data-shot="edithint">进入视角后才能改该机位参数</div>' +
      '<div class="sd-dir-row">' +
        '<button class="sd-dir-btn sd-shot-btn" data-shot="reset" title="回到进入视角时机位的样子">↺ 恢复默认</button>' +
      '</div>' +
      '<div class="sd-sect">步进（机身与看向点一起动）</div>' +
      '<div class="sd-dir-row">' +
        '<span class="sd-dv-lab">步进</span>' +
        '<input class="sd-num" data-shot="step" type="number" step="0.01" min="0.001" value="0.1" title="每次点按的移动距离（米）">' +
        '<span class="sd-dv-lab">米/次</span>' +
      '</div>' +
      '<div class="sd-nudge">' +
        '<button class="sd-nudge-btn" data-nudge="left" title="左移">←</button>' +
        '<button class="sd-nudge-btn" data-nudge="right" title="右移">→</button>' +
        '<button class="sd-nudge-btn" data-nudge="up" title="上移">↑</button>' +
        '<button class="sd-nudge-btn" data-nudge="down" title="下移">↓</button>' +
        '<button class="sd-nudge-btn" data-nudge="fwd" title="前移（朝看向方向）">前</button>' +
        '<button class="sd-nudge-btn" data-nudge="back" title="后移">后</button>' +
      '</div>' +
      '<div class="sd-dir-row">' +
        '<span class="sd-dv-lab">旋转</span>' +
        '<input class="sd-num sd-num-mini" data-shot="astep" type="number" step="1" min="0.5" value="3" title="每次点按的旋转角度">' +
        '<span class="sd-dv-lab">度/次</span>' +
      '</div>' +
      '<div class="sd-rot-grid">' +
        '<span class="sd-dv-lab">水平</span>' +
        '<button class="sd-rot-btn" data-rot="yaw+" title="水平角 +">＋</button>' +
        '<button class="sd-rot-btn" data-rot="yaw-" title="水平角 −">－</button>' +
        '<span class="sd-dv-lab">俯仰</span>' +
        '<button class="sd-rot-btn" data-rot="pitch+" title="俯仰角 +（抬头）">＋</button>' +
        '<button class="sd-rot-btn" data-rot="pitch-" title="俯仰角 −（低头）">－</button>' +
        '<span class="sd-dv-lab">倾斜</span>' +
        '<button class="sd-rot-btn" data-rot="roll+" title="倾斜角 +（画面顺歪）">＋</button>' +
        '<button class="sd-rot-btn" data-rot="roll-" title="倾斜角 −（画面逆歪）">－</button>' +
      '</div>' +
      /* v154：参数只读区默认折叠（面板太高，一屏放不下）；元素仍在 DOM，读取方不受影响 */
      '<details class="sd-more"><summary class="sd-sect">参数（只读）</summary>' +
        '<div class="sd-kv"><span class="sd-dv-lab">位置</span><span class="sd-kv-v" data-sv="pos"></span></div>' +
        '<div class="sd-kv"><span class="sd-dv-lab">方向</span><span class="sd-kv-v" data-sv="tgt"></span></div>' +
        '<div class="sd-kv"><span class="sd-dv-lab">旋转角</span><span class="sd-kv-v" data-sv="rot"></span></div>' +
      '</details>';

    const q = s => wrap.querySelector(s);
    const list = q(".sd-shot-list");
    const editRow = q(".sd-shot-edit-row");
    const editInput = q(".sd-shot-edit");
    const btn = act => q('[data-shot="' + act + '"]');
    const elSNear = q("#sv-near"), elSFar = q("#sv-far"), elSFoc = q("#sv-foc");
    const elAspect = q('[data-shot="aspect"]');
    const banner = q('[data-shot="viewbanner"]'), bannerName = q('[data-shot="viewname"]');
    const bGo = btn("goto"), bReset = btn("reset"), stepIn = q('[data-shot="step"]');
    const nudgeGrid = q(".sd-nudge"), rotGrid = q(".sd-rot-grid"), editHint = q('[data-shot="edithint"]');
    const svPreview = { near: null, far: null, foc: null };

    function fill() {
      const d = window.__director;
      if (!d || !list) return;
      const keep = list.value;
      list.textContent = "";
      (d.listShots() || []).forEach(shot => {
        const o = document.createElement("option");
        o.value = String(shot.id);
        o.textContent = shot.name;
        list.appendChild(o);
      });
      if (!list.options.length) {
        const o = document.createElement("option");
        o.value = ""; o.textContent = "（还没有机位）";
        list.appendChild(o);
      } else if (keep && Array.from(list.options).some(o => o.value === keep)) {
        list.value = keep;
      }
      const has = !!list.value;
      ["remove", "render", "relocate"].forEach(a => { const b = btn(a); if (b) b.disabled = !has; });
      sceneTxtFill();
    svFill();
      syncViewUI();
    }
    const curId = () => { const v = list && list.value; return v ? Number(v) : 0; };
    const curShot = () => (window.__director ? (window.__director.listShots() || []).find(s => s.id === curId()) : null);

    // #5 机位视角模式的 UI 状态：横幅、查看↔退出按钮、编辑门控
    function syncViewUI() {
      const d = window.__director;
      const viewId = d && d.getShotViewId ? d.getShotViewId() : 0;
      const inView = !!viewId;
      const active = inView && viewId === curId();
      banner.hidden = !inView;
      if (inView) {
        const vs = (d.listShots() || []).find(s => s.id === viewId);
        bannerName.textContent = vs ? vs.name : ("机位" + viewId);
      }
      if (bGo) {
        bGo.textContent = active ? "⏹ 退出视角" : "👁 查看";
        bGo.title = active ? "退出机位视角（保存调整并还原视口）" : "进入该机位视角";
        bGo.disabled = !has() && !active;
      }
      // 编辑门控：只有「正在查看的机位」可编辑
      [elSNear, elSFar, elSFoc].forEach(el => el.classList.toggle("sd-off", !active));
      // v42：画幅只需选中机位即可改（不强制先进视角；渲染按机位画幅出图）
      if (elAspect) { elAspect.disabled = !has(); elAspect.classList.toggle("sd-off", !has()); }
      [bReset, nudgeGrid, rotGrid].forEach(el => el.classList.toggle("sd-off", !active));
      if (stepIn) stepIn.disabled = !active;
      if (editHint) editHint.textContent = active
        ? "调整立即生效；「恢复默认」回到进入视角时的参数，退出时自动保存"
        : (inView ? "当前查看的是其他机位，选中它再编辑" : "进入视角后才能编辑该机位参数（画面即机位视角）");
    }
    const has = () => !!list.value;

    function svFill() {
      const d = window.__director;
      const rec = curShot();
      if (!d || !rec) {
        [elSNear, elSFar, elSFoc].forEach(el => { el.querySelector(".sd-dv-v").textContent = "–"; });
        ["pos", "tgt", "rot"].forEach(k => { q('[data-sv="' + k + '"]').textContent = "–"; });
        return;
      }
      q('[data-sv="pos"]').textContent = rec.pos.map(f2s).join(", ");
      q('[data-sv="tgt"]').textContent = rec.target.map(f2s).join(", ");
      const roll = rec.roll || 0;
      q('[data-sv="rot"]').textContent = f1s(shotYawOf(rec)) + "° / " + (shotPitchOf(rec) >= 0 ? "+" : "") + f1s(shotPitchOf(rec)) + "° / " + (roll >= 0 ? "+" : "") + f1s(roll) + "°";
      if (dvBusy([elSNear, elSFar, elSFoc])) return;
      const cr = d.getClipRange ? d.getClipRange() : null;
      const near = svPreview.near != null ? svPreview.near : (rec.clip ? rec.clip.near : (cr ? cr.near : 0.1));
      const far = svPreview.far != null ? svPreview.far : (rec.clip ? rec.clip.far : (cr ? cr.far : 1000));
      const foc = svPreview.foc != null ? svPreview.foc : rec.focal;
      elSNear.querySelector(".sd-dv-v").textContent = f2s(near);
      elSFar.querySelector(".sd-dv-v").textContent = f1s(far);
      elSFoc.querySelector(".sd-dv-v").textContent = Math.round(foc) + " mm";
      if (elAspect) elAspect.value = rec.aspect || "16:9";
    }

    if (list) list.onchange = () => { svFill(); syncViewUI(); showMsg("已选 " + (curShot() ? curShot().name : "")); };

    // v42：画幅切换（机位独立参数，可撤销）；视角模式内即时生效（引擎每帧刷新安全框与显示焦距）
    if (elAspect) elAspect.onchange = () => {
      const d = window.__director; const id = curId();
      if (!d || !id) return;
      const r = d.updateShot(id, { aspect: elAspect.value });
      if (r === "ok") showMsg("画幅已改为 " + elAspect.value + "（视角白框即照片范围，可撤销）");
    };

    // 视角模式内引擎每次变更都广播：面板开着就跟随刷新（所见即所得）
    document.addEventListener("director-state", (ev) => {
      if (ev.detail && ev.detail.what === "shot" && wrap.classList.contains("sd-open")) {
        svPreview.near = svPreview.far = svPreview.foc = null;
        fill();
      }
    });
    // #5 手势锁提醒：模式内尝试自由移动视口 → 文字提醒先退出
    document.addEventListener("director-shotview-blocked", () => {
      showMsg("机位视角模式中：先点「⏹ 退出视角」再操作视口");
    });

    const bAdd = btn("add");
    if (bAdd) bAdd.onclick = (e) => {
      e.stopPropagation();
      const d = window.__director;
      if (!d) { showMsg("导演台模块未就绪"); return; }
      const shot = d.addShot();
      if (shot === "in-view") { showMsg("机位视角模式中：先退出视角再新增"); return; }
      fill();
      if (shot && list) list.value = String(shot.id);
      showMsg("已记录机位：" + (shot ? shot.name : "") + "（含裁剪/焦距）");
    };

    const bDel = btn("remove");
    if (bDel) bDel.onclick = (e) => {
      e.stopPropagation();
      const d = window.__director; const id = curId();
      if (!d || !id) { showMsg("先选一个机位"); return; }
      const r = d.removeShot(id);
      fill();
      showMsg(r === "ok" ? "机位已移除" : "没有这个机位");
    };

    // v32：改名用内联输入行（Android WebView 的 prompt 不可控，v31 教训）
    const bRename = btn("rename");
    if (bRename) bRename.onclick = (e) => {
      e.stopPropagation();
      const d = window.__director; const id = curId();
      if (!d || !id) { showMsg("先选一个机位"); return; }
      const shot = curShot();
      if (editInput) editInput.value = shot ? shot.name : "";
      if (editRow) { editRow.hidden = false; if (editInput) editInput.focus(); }
    };
    const bRenameOk = btn("rename-ok");
    if (bRenameOk) bRenameOk.onclick = (e) => {
      e.stopPropagation();
      const d = window.__director; const id = curId();
      if (!d || !id) { showMsg("先选一个机位"); return; }
      /* v156 需求7：机位名称不可重名（导出按名称输出，重名会目录冲突） */
      const nv = (editInput ? editInput.value : "").trim();
      if (nv) {
        const dup = (d.shots || []).filter(function (s2) { return s2.id !== id && (s2.name || "").trim() === nv; })[0];
        if (dup) { showMsg("重名：已有机位「" + nv + "」，换一个名字"); return; }
      }
      const r = d.renameShot(id, editInput ? editInput.value : "");
      if (editRow) editRow.hidden = true;
      fill();
      if (list) list.value = String(id);
      showMsg(r === "ok" ? "已重命名" : (r === "no-name" ? "名字不能为空" : "没有这个机位"));
    };
    const bRenameNo = btn("rename-no");
    if (bRenameNo) bRenameNo.onclick = (e) => {
      e.stopPropagation();
      if (editRow) editRow.hidden = true;
    };

    const bRelocate = btn("relocate");
    if (bRelocate) bRelocate.onclick = (e) => {
      e.stopPropagation();
      const d = window.__director; const id = curId();
      if (!d || !id) { showMsg("先选一个机位"); return; }
      const r = d.relocateShot(id);
      if (r === "in-view") { showMsg("机位视角模式中：先退出视角再重定位"); return; }
      fill();
      if (list) list.value = String(id);
      showMsg(r === "ok" ? "已把该机位重定位到当前视角（含裁剪/焦距）" : "没有这个机位");
    };

    // #5：查看 = 进入机位视角；正在查看时 = 退出并保存
    /* v154 老板 12-23：正在看 A 时点 B，直接退出 A 再进 B，不再弹「先选中正在查看的机位」。
     * 引擎 enterShotView 内部已自带 exitShotView(true)，这里只区分「点的是当前机位 = 退出」和「换机位 = 切换」。 */
    if (bGo) bGo.onclick = (e) => {
      e.stopPropagation();
      const d = window.__director; const id = curId();
      if (!d) { showMsg("导演台模块未就绪"); return; }
      const viewId = d.getShotViewId ? d.getShotViewId() : 0;
      if (viewId && viewId === id) {
        const r = d.exitShotView(true);
        fill();
        if (list) list.value = String(id);
        showMsg(r === "ok" ? "已退出机位视角（调整已保存，可撤销）" : "已退出机位视角");
        return;
      }
      if (!id) { showMsg("先选一个机位"); return; }
      const switching = !!viewId;
      const r = d.enterShotView(id);
      if (r === "ok") {
        fill();
        if (list) list.value = String(id);
        showMsg(switching
          ? "已退出上一个机位视角（已保存），进入「" + (curShot() ? curShot().name : "") + "」"
          : "已进入机位视角：调整即时生效，移动视口会被提醒");
      } else showMsg("没有这个机位");
    };

    const bRender = btn("render");
    if (bRender) bRender.onclick = async (e) => {
      e.stopPropagation();
      const d = window.__director; const id = curId();
      if (!d || !id) { showMsg("先选一个机位"); return; }
      showMsg("正在渲染照片…");
      const r = await d.renderShot(id);   // v42：尺寸按机位画幅（长边 1280）
      if (r && r.ok) {
        showShotPreview(r);
        showMsg("已渲染 " + r.name + "（" + r.width + "×" + r.height + "），可保存到相册 / 另存为 / 分享");
      } else {
        showMsg("渲染失败：" + ((r && (r.detail || r.reason)) || "未知"));
      }
    };

    /* v134 MYT-0012 F-10 机位级场景绑定：v154 按老板 12-23 要求移出面板 UI，
     * 仅在导出（projects-ui）与场景改名同步时读旧数据，不再提供面板入口。 */
    /* v154：机位面板已无场景绑定入口（老板 12-23）；场景改名时面板无需刷新。 */
    /* v154：面板不再有场景绑定入口；函数保留为空实现（fill() 与改名同步事件仍会调） */
    function sceneTxtFill() { }

    if (bReset) bReset.onclick = (e) => {
      e.stopPropagation();
      const d = window.__director; const id = curId();
      if (!d || !id) { showMsg("先选一个机位"); return; }
      const r = d.resetShot ? d.resetShot(id) : "no-api";
      svPreview.near = svPreview.far = svPreview.foc = null;
      fill();
      if (list) list.value = String(id);
      if (r === "ok") showMsg("已恢复进入视角时的参数（可撤销）");
      else showMsg(r === "no-api" ? "引擎版本过旧，无恢复接口" : "没有这个机位");
    };

    // 本机位裁剪/焦距：拖动=本地预览，提交才 updateShot（可撤销；视角模式内画面即时跟随）
    const svCommitClip = (near, far) => {
      const d = window.__director; const id = curId();
      if (!d || !id || !d.updateShot) { showMsg("导演台模块未就绪"); return; }
      const n = Math.max(0.01, near);
      const f = Math.max(n * 2, far);
      d.updateShot(id, { clip: { near: n, far: f } });
      svPreview.near = svPreview.far = null;
      fill();
      if (list) list.value = String(id);
    };
    bindDragVal(elSNear, {
      get: () => {
        const rec = curShot();
        if (svPreview.near != null) return svPreview.near;
        const cr = window.__director && window.__director.getClipRange ? window.__director.getClipRange() : null;
        return rec ? (rec.clip ? rec.clip.near : (cr ? cr.near : 0.1)) : 0.1;
      },
      set: v => { svPreview.near = v; elSNear.querySelector(".sd-dv-v").textContent = f2s(v); },
      map: DV_CLIP_MAP, min: 0.01, max: 1e9, render: () => {},
      commit: v => {
        const rec = curShot();
        const farNow = (svPreview.far != null ? svPreview.far : (rec && rec.clip ? rec.clip.far : (window.__director && window.__director.getClipRange ? window.__director.getClipRange().far : 1000)));
        svCommitClip(v, Math.max(v * 2, farNow));
        showMsg((rec ? rec.name : "机位") + " 近 = " + v.toFixed(2) + "（可撤销）");
      }
    });
    bindDragVal(elSFar, {
      get: () => {
        const rec = curShot();
        if (svPreview.far != null) return svPreview.far;
        const cr = window.__director && window.__director.getClipRange ? window.__director.getClipRange() : null;
        return rec ? (rec.clip ? rec.clip.far : (cr ? cr.far : 1000)) : 1000;
      },
      set: v => { svPreview.far = v; elSFar.querySelector(".sd-dv-v").textContent = f1s(v); },
      map: DV_CLIP_MAP, min: 0.1, max: 1e9, render: () => {},
      commit: v => {
        const rec = curShot();
        const nearNow = (svPreview.near != null ? svPreview.near : (rec && rec.clip ? rec.clip.near : 0.05));
        svCommitClip(nearNow, v);
        showMsg((rec ? rec.name : "机位") + " 远 = " + Math.max(nearNow * 2, v).toFixed(1) + "（可撤销）");
      }
    });
    bindDragVal(elSFoc, {
      get: () => (svPreview.foc != null ? svPreview.foc : (curShot() ? curShot().focal : 50)),
      set: v => { svPreview.foc = v; elSFoc.querySelector(".sd-dv-v").textContent = Math.round(v) + " mm"; },
      map: DV_FOCAL_MAP, min: 1, max: 500, render: () => {},
      commit: v => {
        const d = window.__director; const id = curId();
        if (!d || !id || !d.updateShot) { showMsg("导演台模块未就绪"); return; }
        d.updateShot(id, { focal: v });
        svPreview.foc = null;
        fill();
        if (list) list.value = String(id);
        showMsg((curShot() ? curShot().name : "机位") + " 焦距 = " + Math.round(v) + " mm（可撤销）");
      }
    });

    // 步进移动：引擎 nudgeShot（机身+看向点一起动，朝向不变）
    wrap.querySelectorAll(".sd-nudge-btn").forEach(b => {
      b.addEventListener("click", (e) => {
        e.stopPropagation();
        const d = window.__director; const id = curId();
        if (!d || !id || !d.nudgeShot) { showMsg("导演台模块未就绪"); return; }
        const step = Math.max(0.001, parseFloat(stepIn.value) || 0.1);
        const r = d.nudgeShot(id, b.dataset.nudge, step);
        const name = curShot() ? curShot().name : "机位";
        const cn = { left: "左移", right: "右移", up: "上移", down: "下移", fwd: "前移", back: "后移" }[b.dataset.nudge];
        showMsg(r === "ok" ? name + " " + cn + " " + step + " 米（可撤销）" : "没有这个机位");
      });
    });

    // #7 三轴步进旋转：水平/俯仰/倾斜 ±（角度步进默认 3°可改）
    wrap.querySelectorAll(".sd-rot-btn").forEach(b => {
      b.addEventListener("click", (e) => {
        e.stopPropagation();
        const d = window.__director; const id = curId();
        if (!d || !id || !d.rotateShotAxis) { showMsg("导演台模块未就绪"); return; }
        const astep = Math.max(0.5, parseFloat(q('[data-shot="astep"]').value) || 3);
        const axis = b.dataset.rot.slice(0, -1);
        const sign = b.dataset.rot.slice(-1) === "+" ? 1 : -1;
        const r = d.rotateShotAxis(id, axis, sign * astep);
        const name = curShot() ? curShot().name : "机位";
        const cn = { yaw: "水平", pitch: "俯仰", roll: "倾斜" }[axis];
        showMsg(r === "ok" ? name + " " + cn + "角 " + (sign > 0 ? "+" : "−") + astep + "°（可撤销）" : "没有这个机位");
      });
    });

    wrap.__sdRefresh = () => { fill(); };
    fill();
    return null;   // 机位组没有要收养的 SS 按钮
  }


  /* v14 统一导入入口：一个按钮，按后缀自动分流
   *   .glb/.gltf            → PlayCanvas container 资产（导演台道具，落在 3D 游标）
   *   .ply/.splat/.sog/.ksplat/.spz/.ssproj/.json/.webp/.txt → SS 原生泼溅导入管线
   * 引擎没有 OBJ 解析器，所以 .obj 不在列表里。
   */
  const SPLAT_EXT = ['.ply', '.splat', '.sog', '.ksplat', '.spz', '.ssproj', '.json', '.webp', '.txt'];
  let assetInput = null;
  function pickAssets() {
    if (!assetInput) {
      assetInput = document.createElement('input');
      assetInput.type = 'file';
      assetInput.multiple = true;
    // 不设置 accept：Android 会把它翻译成 MIME 白名单，.glb/.ply 没有对应 MIME，
    // 混进 .json/.webp/.txt 后会让 glb/ply 在系统选择器里不可选。类型判断放 JS 里做。
      assetInput.style.display = 'none';
      assetInput.addEventListener('change', () => {
        const files = Array.from(assetInput.files || []);
        assetInput.value = '';
        if (!files.length) return;
        files.forEach((f) => {
          const name = (f.name || '').toLowerCase();
          const isModel = name.endsWith('.glb') || name.endsWith('.gltf');
          if (isModel) {
            const d = window.__director;
            if (!d || !d.importModel) { showMsg('导演台模块未就绪'); return; }
            showMsg('正在导入模型 ' + f.name + '…');
            d.importModel(f);
          } else if (SPLAT_EXT.some(ext => name.endsWith(ext))) {
            const sc = window.scene;
            if (!sc || !sc.events) { showMsg('编辑器未就绪'); return; }
            showMsg('正在导入泼溅 ' + f.name + '…');
            sc.events.invoke('import', [{ filename: f.name, contents: f }]);
          } else {
            showMsg('不支持的文件：' + f.name);
          }
        });
      });
      document.body.appendChild(assetInput);
    }
    assetInput.click();
  }

  /* v25：定位组——重设变换基准点
   *   中心：基准点移到模型包围盒中心
   *   游标：基准点移到 3D 游标所在位置
   * 基准点变化后，旋转/缩放都绕新点进行；只动基准点，不动模型。
   */
  function buildAnchorButtons(container) {
    const mk = (ico, title, act, okMsg) => {
      const b = makeShell('<span class="sd-ico">' + ico + '</span>', 'sd-anchor-btn');
      b.title = title;
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        const d = window.__director;
        if (!d || !d[act]) { showMsg('导演台模块未就绪'); return; }
        const r = d[act]();
        showMsg(
          r === 'ok' ? okMsg :
          r === 'same' ? '基准点已经在那里了' :
          r === 'no-selection' ? '先选中一个人偶或模型' :
          r === 'no-cursor' ? '先点「游标」在场景里定个位置' : '已取消');
      });
      container.appendChild(b);
      return b;
    };
    mk('⊙', '基准点定位到密度中心', 'anchorPivotToCenter', '基准点已移到模型密度中心（可撤销）');
    mk('⌖', '基准点定位到游标点', 'anchorPivotToCursor', '基准点已移到 3D 游标（可撤销）');
    // v26：第三个按钮，把基准点放回模型自己的原点。前两个把基准点挪到别处，
    // 这个负责挪回来，三个一组才对得起“定位”这个名字。
    mk('↺', '重设基准点（回到模型原点）', 'resetPivot', '基准点已重置到模型原点（可撤销）');
  }

  function buildDock(def) {
    const dock = makeShell('', 'sd-dock sd-' + def.pos);
    dock.dataset.dock = def.id;
    document.body.appendChild(dock);

    const handle = makeShell('≡', 'sd-handle');
    const label = makeShell(def.label, 'sd-label');
    const collapse = makeShell('▪', 'sd-collapse');

    if (def.menuOptions) {
      // v11：撤销/重做先挂（左起撤销、重做、渲染）
      (def.extra || []).forEach(t => { const el = makeExtraBtn(t, dock); if (el) dock.appendChild(el); });
      adoptProjectButtons(dock);   // v34：保存/返回收进顶部菜单停靠栏
      // v3：把 SS 五个一级菜单的 .menu-panel 整体搬进各自子面板容器
      // 菜单行点击绑定在行上（stopPropagation），整体搬后功能保留；
      // 行点击后 SS 会隐藏面板，用 MutationObserver 同步关闭我们的 wrap
      const menuRoot = document.getElementById('menu');
      const panels = {};
      let pi = 0;
      document.querySelectorAll('#menu > .menu-panel').forEach(p => { panels[MENU_ORDER[pi++]] = p; });
      TOP_MENUS.forEach(m => {
        const btn = makeShell(`<span class="sd-ico">${m.ico}</span><span class="sd-name">${m.name}</span><span class="sd-dot"></span>`, 'sd-grp-btn sd-menu-grp');
        btn.dataset.grp = 'menu-' + m.key;
        const wrap = makeShell('', 'sd-sub-wrap sd-menu-panel');
        wrap.dataset.menukey = 'menu-' + m.key;
        const p = panels[m.key];
        if (p) {
          wrap.appendChild(p);
          new MutationObserver(() => {
            if (p.classList.contains('pcui-hidden') && st && st.openPanels.has('menu-' + m.key)) {
              st.openPanels.delete('menu-' + m.key);
              wrap.classList.remove('sd-open');
              btn.classList.remove('sd-active');
            }
          }).observe(p, { attributes:true, attributeFilter:['class'] });
        }
        (menuRoot || document.body).appendChild(wrap);
        allPanels.set('menu-' + m.key, wrap);
        btn.onclick = () => toggleNamed('menu-' + m.key, btn, dock);
        dock.appendChild(btn);
      });
      // v11：场景按钮移入导演台子面板（data-role="scene-toggle"），顶栏不再放
    } else if (def.viewOptions) {
      // 右侧：三个一级分组——相机（机位管理）、设置（外观/浮层/设置）、定位（框选/回原点）
      [
        // v38：视口组（全局相机参数，收养四个模式按钮）→ 机位组（每机位独立裁剪/焦距）→ 设置 → 定位
        ["视口", ["right-toolbar-orbit-mode", "right-toolbar-fly-mode", "right-toolbar-frame-selection", "right-toolbar-camera-origin"]],
        ["机位", []],
        ["设置", ["right-toolbar-appearance", "right-toolbar-overlays", "right-toolbar-settings"]],
        ["定位", []]
      ].forEach(function(pair){
        var name = pair[0], ids = pair[1];
        var ico = name === "视口" ? "👁" : (name === "机位" ? "🎥" : (name === "设置" ? "⚙️" : "🎯"));
        var g = makeShell('<span class="sd-ico">' + ico + '</span><span class="sd-name">' + name + '</span><span class="sd-dot"></span>', "sd-grp-btn");
        var wrap = makeShell("", "sd-sub-wrap");
        var modes = null;
        if (name === "视口") modes = buildViewportPanel(wrap);   // v38 全局相机面板（模式按钮收养位在面板顶部）
        else if (name === "机位") buildShotPanel(wrap);          // v38 机位面板（无收养位）
        // 视口组把四个模式按钮收养进面板顶部那行；其余组照旧平铺
        ids.forEach(function(id){ adopt(id, modes || wrap); });
        // v25：定位组追加三个「重设基准点」按钮；v33：测量按钮也收进定位组
        if (name === "定位") { adopt('bottom-toolbar-measure', wrap); buildAnchorButtons(wrap); }
        document.body.appendChild(wrap);
        allPanels.set(name, wrap);
        g.onclick = function(){ toggleNamed(name, g, dock); };
        dock.appendChild(g);
      });
      } else if (def.dirBar) {
      // v12 底栏五连：选择/游标/摆放人偶/变换/导演台（删除已移入导演台面板）
      const gx = GROUPS['xform'];
      const xwrap = makeShell('', 'sd-sub-wrap');
      xwrap.dataset.grp = 'xform';
      gx.ids.forEach(id => adopt(id, xwrap));
      document.body.appendChild(xwrap);
      allPanels.set('xform', xwrap);
      // v156 需求3：点缩放按钮同时弹 XYZ 面板（捕获阶段，不拦截原生工具激活；再点面板关闭）
      xwrap.addEventListener('click', function (e) {
        const sb = e.target.closest && e.target.closest('#bottom-toolbar-scale');
        if (sb && window.__sdToggleScaleSheet) window.__sdToggleScaleSheet();
      }, true);
      const dwrap2 = makeShell(DIR_PANEL_HTML, 'sd-sub-wrap sd-dir-panel');
      document.body.appendChild(dwrap2);
      allPanels.set(DIR_NAME, dwrap2);
      bindDirectorPanel(dwrap2);
      [
        // v33：游标+移动合并为一组；v34 组名「游标相关」→「游标」（三钮不变）
        { act:'cursorgrp', ico:'🎯', name:'游标' },
        { act:'xform',    ico:'🔢', name:'变换' },
        { act:'director', ico:'🎬', name:DIR_NAME }
      ].forEach(b => {
        const btn = makeShell(`<span class="sd-ico">${b.ico}</span><span class="sd-name">${b.name}</span><span class="sd-dot"></span>`, 'sd-grp-btn sd-dir-act');
        btn.dataset.act = b.act;
        // 注意：dataset 赋值不能作为 if/else 链的首项，否则会吃掉后续所有分支
        if (b.act === 'xform') {
          btn.dataset.grp = 'xform';
          btn.onclick = () => toggleGroup('xform', dock);
        }

        else if (b.act === 'cursorgrp') {
          // v33：游标相关组——三钮带图标+文字（老板指定），替换原「游标」直按+「移动」纯图标组
          const cwrap = makeShell(
            '<button class="sd-dir-btn sd-cur-btn" data-cact="cursor" title="点击画布放置/取消 3D 游标"><span class="sd-ico">🎯</span><span class="sd-txt">设置游标</span></button>' +
            '<button class="sd-dir-btn sd-cur-btn" data-cact="move" title="把选中对象移到 3D 游标"><span class="sd-ico">🧲</span><span class="sd-txt">移动模型</span></button>' +
            '<button class="sd-dir-btn sd-cur-btn" data-cact="copy" title="复制选中对象到 3D 游标"><span class="sd-ico">📋</span><span class="sd-txt">复制模型</span></button>',
            'sd-sub-wrap sd-dir-panel sd-cur-panel');
          cwrap.dataset.grp = 'cursorgrp';
          document.body.appendChild(cwrap);
          allPanels.set('游标', cwrap);
          cwrap.addEventListener('click', (e) => {
            const cb = e.target.closest('[data-cact]');
            if (!cb) return;
            e.stopPropagation();
            const dd = window.__director;
            if (!dd) { showMsg('导演台模块未就绪'); return; }
            if (cb.dataset.cact === 'cursor') {
              const r = dd.armPlaceCursor();
              showMsg(r === 'place-cursor' ? '点击画布放置 3D 游标（再点取消）' : '已取消放置');
            } else if (cb.dataset.cact === 'move') {
              const r = dd.moveSelectedToCursor();
              showMsg(r === 'ok' ? '已移到 3D 游标（可撤销）' :
                      r === 'no-selection' ? '先选中一个对象' :
                      r === 'no-cursor' ? '先点「设置游标」定个位置' : '已取消');
            } else {
              const r = dd.copySelectedToCursor ? dd.copySelectedToCursor() : 'no-api';
              showMsg(r === 'ok' ? '副本已生成在游标处（可撤销）' :
                      r === 'no-selection' ? '先选中一个对象' :
                      r === 'no-cursor' ? '先点「设置游标」定个位置' :
                      r === 'no-api' ? '引擎版本过旧，无复制接口' : '已取消');
            }
            closeAll(docks.find(s => s.dock === dock) || { openPanels: new Set() });
          });
          btn.onclick = () => toggleNamed('游标', btn, dock);
        }
        else btn.onclick = () => toggleNamed(DIR_NAME, btn, dock);
        dock.appendChild(btn);
      });
    } else if (def.marksDock) {
      /* v153：三个 pj 按钮（角色/场景/导出）由 adoptProjectButtons 搬进来，这里只做门控 */
    } else {
      def.groupIds.forEach(gid => dock.appendChild(makeGroupBtn(gid, dock)));
    }
    (def.extra || []).forEach(t => { const el = makeExtraBtn(t, dock); if (el && el.parentElement !== dock) dock.appendChild(el); });
    dock.appendChild(label);
    dock.appendChild(collapse);
    dock.insertBefore(handle, dock.firstChild);

    const st = { def, dock, handle, pos: def.pos, freePos: null, openPanels: new Set(), collapsed: false };

    // 点 dock 外区域时关闭已开的菜单 wrap（SS 行点击自关由 observer 同步）
    addEventListener('pointerdown', (e) => {
      if (!st.openPanels.size) return;
      if (st.dock.contains(e.target)) return;
      let inWrap = false;
      st.openPanels.forEach(k => { const w = allPanels.get(k); if (w && w.contains(e.target)) inWrap = true; });
      if (inWrap) return;
      closeAll(st);
    }, true);

    function setCollapsed(v) {
      st.collapsed = v;
      dock.classList.toggle('sd-collapsed', v);
      handle.innerHTML = v ? (def.collapsedLabel || def.label) : '≡';
      if (v) closeAll(st); else applyDockPos(st);
    }
    collapse.onclick = (e) => { e.stopPropagation(); setCollapsed(!st.collapsed); };
    handle.addEventListener('click', (e) => {
      if (!st.collapsed) return;
      e.stopPropagation(); setCollapsed(false);
    });

    setupDrag(st);
    docks.push(st);
    applyDockPos(st);
  }

  /* ===================== 子面板开关与定位 =====================
   * 流程：清残留内联 → 按停靠方向设 sd-side/sd-up → 隐藏量真实 rect → 计算钳屏位置 → 双 rAF 校准
   * 多面板同开用 slot 错层（slot*(宽/高+8)）防重叠
   */

  function toggleNamed(name, g, dock) {
    const st = docks.find(s => s.dock === dock);
    const wrap = allPanels.get(name);
    if (!st || !wrap) return;
    if (st.openPanels.has(name)) {
      st.openPanels.delete(name); wrap.classList.remove('sd-open'); g.classList.remove('sd-active');
    } else {
      st.openPanels.add(name); g.classList.add('sd-active');
      const mp = wrap.querySelector('.menu-panel');
      if (mp) mp.classList.remove('pcui-hidden');
      // v12b：导演台面板每次展开都重新灌一次下拉（角色/动作）
      if (wrap.__sdRefresh) wrap.__sdRefresh(true);
      placeNamed(name, g, st);
      wrap.classList.add('sd-open');
      requestAnimationFrame(() => requestAnimationFrame(() => { if (st.openPanels.has(name)) placeNamed(name, g, st); }));
    }
  }

  /* v154 老板 12-23：子面板不要压在顶部「标记分组」停靠栏上。
   * 做法：拿 marks 停靠栏（或任一同区域顶部 dock）的实际底边，把面板顶边推到它下面，
   * 同时收紧 max-height，保证面板还在屏内。没开标记分组时（非 3D 页）自动跳过。 */
  function avoidTopDocks(wrap, top, left, w, h) {
    var pad = 8;
    var floors = [];
    document.querySelectorAll('.sd-dock').forEach(function (d) {
      if (d.contains(wrap)) return;
      var r = d.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) return;                    // 折叠/隐藏态跳过
      if (d.classList.contains('sd-collapsed')) return;
      var horizontal = d.classList.contains('sd-top') || d.classList.contains('sd-bottom');
      if (!horizontal) return;                                     // 只避让横向停靠栏
      /* 只避让上半屏那一条（标记分组/菜单），底部「工具」栏不该把面板往下压 */
      if (r.top > window.innerHeight * 0.4) return;
      var overlapsX = !(r.right <= left || r.left >= left + w);
      if (!overlapsX) return;
      if (r.bottom <= top + 1) return;                             // 已在其下方
      floors.push(r.bottom + 6);
    });
    if (!floors.length) return { top: top, maxH: 0 };
    var floor = Math.max.apply(null, floors);
    /* max-height 只约束内容盒，内边距/边框会额外撑高；用计算样式取，别依赖二次布局后的 rect */
    var cs0 = getComputedStyle(wrap);
    var chrome = (parseFloat(cs0.paddingTop) || 0) + (parseFloat(cs0.paddingBottom) || 0) +
                 (parseFloat(cs0.borderTopWidth) || 0) + (parseFloat(cs0.borderBottomWidth) || 0);
    var maxH = Math.max(160, window.innerHeight - floor - pad - chrome);
    return { top: floor, maxH: maxH, chrome: chrome };
  }

  function placeNamed(name, g, st) {
    const wrap = allPanels.get(name);
    wrap.style.left = ''; wrap.style.top = '';
    const vertical = (st.pos==='left' || st.pos==='right');
    wrap.classList.toggle('sd-side', vertical);
    wrap.classList.toggle('sd-up', !vertical);
    wrap.style.visibility = 'hidden'; wrap.classList.add('sd-open');
    const b = g.getBoundingClientRect(), w = wrap.getBoundingClientRect();
    wrap.style.visibility = '';
    const slot = Array.from(st.openPanels).indexOf(name);
    if (!vertical) {
      const stagger = slot * (w.height + 8);
      let left = Math.max(8, Math.min(b.left + b.width/2 - w.width/2, innerWidth - w.width - 8));
      let top = st.pos==='bottom' ? b.top - w.height - 10 - stagger : b.bottom + 10 + stagger;
      top = Math.max(8, Math.min(top, innerHeight - w.height - 8));
      wrap.style.left = left + 'px'; wrap.style.top = top + 'px';
    } else {
      const stagger = slot * (w.width + 8);
      let top = Math.max(8, Math.min(b.top + b.height/2 - w.height/2, innerHeight - w.height - 8));
      let left = st.pos==='left' ? b.right + 10 + stagger : b.left - w.width - 10 - stagger;
      left = Math.max(8, Math.min(left, innerWidth - w.width - 8));
      /* v154：竖排/横排都先避让顶部停靠栏，再夹屏 */
      var av = avoidTopDocks(wrap, top, left, w.width, w.height);
      if (av.maxH) {
        wrap.style.maxHeight = av.maxH + 'px';
        top = Math.max(8, Math.min(av.top, innerHeight - av.maxH - av.chrome - 8));
      } else {
        top = Math.max(8, Math.min(top, innerHeight - w.height - 8));
        wrap.style.maxHeight = '';
      }
      wrap.style.left = left + 'px'; wrap.style.top = top + 'px';
    }
  }

  function toggleGroup(gid, dock) {
    const st = docks.find(s => s.def.groupIds.includes(gid));
    const wrap = allPanels.get(gid);
    const btn = dock.querySelector(`[data-grp="${gid}"]`);
    if (!st || !wrap) return;
    if (st.openPanels.has(gid)) {
      st.openPanels.delete(gid); wrap.classList.remove('sd-open'); btn.classList.remove('sd-active');
    } else {
      st.openPanels.add(gid); btn.classList.add('sd-active');
      placeWrap(gid, st);
      wrap.classList.add('sd-open');
      requestAnimationFrame(() => requestAnimationFrame(() => { if (st.openPanels.has(gid)) placeWrap(gid, st); }));
    }
  }

  function closeAll(st) {
    st.openPanels.forEach(gid => {
      allPanels.get(gid).classList.remove('sd-open');
      const b = st.dock.querySelector(`[data-grp="${gid}"]`);
      if (b) b.classList.remove('sd-active');
    });
    st.openPanels.clear();
  }

  // v39 #1: system status-bar height for clamp floors. env() only resolves at
  // used-value time, so measure a probe element instead of reading the var
  // (custom properties return the raw token, parseFloat gives NaN).
  let safeProbe = null;
  function safeTopPx() {
    if (!safeProbe) {
      safeProbe = document.createElement('div');
      safeProbe.style.cssText = 'position:fixed;top:env(safe-area-inset-top,0px);left:0;width:0;height:0;visibility:hidden;pointer-events:none;';
      document.body.appendChild(safeProbe);
    }
    const v = parseFloat(getComputedStyle(safeProbe).top);
    return isFinite(v) && v > 0 ? v : 0;
  }

  function applyDockPos(st) {
    const { dock } = st;
    dock.className = 'sd-dock sd-' + st.pos + (st.collapsed ? ' sd-collapsed' : '');
    dock.style.left=''; dock.style.top=''; dock.style.right=''; dock.style.bottom=''; dock.style.transform='';
    if (!st.freePos) return;
    const r = dock.getBoundingClientRect();
    if (st.pos==='bottom' || st.pos==='top') {
      dock.style.transform = 'none';
      dock.style.left = st.freePos.left + 'px';
    } else {
      dock.style.transform = 'none';
      // v28b: 行内 top 会盖过 dock.css 的避让规则，所以这里也要夹一次：
      // 拖动后的左右停靠区同样不能顶到工程页的保存/返回条。
      const barBottom = parseFloat(getComputedStyle(document.body).getPropertyValue('--sd-bar-bottom')) || 0;
      const minTop = Math.max(barBottom ? barBottom + 6 : 8, safeTopPx());   // v39 #1 避让系统栏
      dock.style.top = Math.max(minTop, st.freePos.top) + 'px';
    }
  }

  function placeWrap(gid, st) {
    const btn = st.dock.querySelector(`[data-grp="${gid}"]`);
    const wrap = allPanels.get(gid);
    wrap.style.left = ''; wrap.style.top = '';
    const vertical = (st.pos==='left' || st.pos==='right');
    wrap.classList.toggle('sd-side', vertical);
    wrap.classList.toggle('sd-up', !vertical);
    wrap.style.visibility = 'hidden'; wrap.classList.add('sd-open');
    const b = btn.getBoundingClientRect(), w = wrap.getBoundingClientRect();
    wrap.style.visibility = '';
    const slot = Array.from(st.openPanels).indexOf(gid);
    if (!vertical) {
      const stagger = slot * (w.height + 8);
      let left = Math.max(8, Math.min(b.left + b.width/2 - w.width/2, innerWidth - w.width - 8));
      let top = st.pos==='bottom' ? b.top - w.height - 10 - stagger : b.bottom + 10 + stagger;
      top = Math.max(8, Math.min(top, innerHeight - w.height - 8));
      wrap.style.left = left + 'px'; wrap.style.top = top + 'px';
    } else {
      const stagger = slot * (w.width + 8);
      let top = Math.max(8, Math.min(b.top + b.height/2 - w.height/2, innerHeight - w.height - 8));
      let left = st.pos==='left' ? b.right + 10 + stagger : b.left - w.width - 10 - stagger;
      left = Math.max(8, Math.min(left, innerWidth - w.width - 8));
      /* v154：同上，避让顶部停靠栏后再夹屏 */
      var av2 = avoidTopDocks(wrap, top, left, w.width, w.height);
      if (av2.maxH) {
        wrap.style.maxHeight = av2.maxH + 'px';
        top = Math.max(8, Math.min(av2.top, innerHeight - av2.maxH - av2.chrome - 8));
      } else {
        top = Math.max(8, Math.min(top, innerHeight - w.height - 8));
        wrap.style.maxHeight = '';
      }
      wrap.style.left = left + 'px'; wrap.style.top = top + 'px';
    }
  }

  function nearestEdge(x, y) {
    const dist = { top: y*0.8, bottom: (innerHeight - y)*0.8, left: x, right: innerWidth - x };
    return Object.keys(dist).sort((a,b)=>dist[a]-dist[b])[0];
  }

  /* ===================== 拖动吸附 =====================
   * pointerdown 只记状态不清对边定位（防未拖动永久丢失锚定）；
   * move 用增量判阈值（CDP 合成事件 movementX 恒 0）；上下边距离加权 0.8 更易命中横排
   */
  function setupDrag(st) {
    const { dock, handle } = st;
    let drag = null;
    handle.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation();
      try { handle.setPointerCapture(e.pointerId); } catch (err) {}
      drag = { moved:false, free:null, pid:e.pointerId, lastX:e.clientX, lastY:e.clientY };
      dock.classList.add('sd-dragging');
      document.body.classList.add('sd-drag-any');
    });
    addEventListener('pointermove', (e) => {
      if (!drag || e.pointerId !== drag.pid) return;
      const mdx = e.clientX - drag.lastX, mdy = e.clientY - drag.lastY;
      drag.lastX = e.clientX; drag.lastY = e.clientY;
      if (!drag.moved && Math.abs(mdx) < 4 && Math.abs(mdy) < 4) return;
      drag.moved = true;
      e.preventDefault();
      if (st.collapsed) return;
      const edge = nearestEdge(e.clientX, e.clientY);
      if (edge !== st.pos) { st.pos = edge; dock.className = 'sd-dock sd-' + edge; dock.offsetHeight; }
      dock.style.right = 'auto'; dock.style.bottom = 'auto';
      const r = dock.getBoundingClientRect();
      const nl = Math.max(6, Math.min(e.clientX - r.width/2,  innerWidth  - r.width  - 6));
      const nt = Math.max(Math.max(6, safeTopPx()), Math.min(e.clientY - r.height/2, innerHeight - r.height - 6));   // v39 #1
      dock.style.transform = 'none';
      dock.style.left = nl + 'px';
      dock.style.top  = nt + 'px';
      drag.free = { left: nl, top: nt };
    }, {passive:false});
    function endDrag(e) {
      if (!drag) return;
      if (e && e.pointerId !== undefined && e.pointerId !== drag.pid) return;
      const moved = drag.moved, free = drag.free;
      dock.classList.remove('sd-dragging');
      document.body.classList.remove('sd-drag-any');
      drag = null;
      if (!moved || !free) return;
      const r = dock.getBoundingClientRect();
      const m = 8;
      if (st.pos==='bottom' || st.pos==='top') st.freePos = { left: Math.max(m, Math.min(free.left, innerWidth - r.width - m)) };
      else st.freePos = { top: Math.max(Math.max(m, safeTopPx()), Math.min(free.top, innerHeight - r.height - m)) };   // v39 #1
      closeAll(st);
      applyDockPos(st);
      dock.offsetHeight;
      showMsg(st.def.label + '组已吸附: ' + ({top:'顶部',bottom:'底部',left:'左侧',right:'右侧'})[st.pos]);
    }
    addEventListener('pointerup', endDrag);
    addEventListener('pointercancel', endDrag);
    addEventListener('touchmove', (e) => { if (drag) e.preventDefault(); }, {passive:false});
  }

  // v6：弹窗统一改成全屏列表风：左上角返回按钮（替代右上角 ✕）。
  // PCUI 弹窗关闭就是自身 hidden；返回钮用绝对定位盖在 header 左侧
  function addCloseBtn(host, onClick) {
    if (!host || host.querySelector(':scope > .sd-close-btn')) return;
    const b = makeShell('‹ 返回', 'sd-back-btn sd-close-btn');
    b.style.cssText = 'position:absolute;left:0.4rem;top:0.45rem;z-index:20;';
    b.addEventListener('pointerdown', e => e.stopPropagation());
    b.onclick = (e) => { e.stopPropagation(); onClick(); };
    host.appendChild(b);
  }

  /* ===================== 全屏层接管（弹窗/场景/外观/浮层/设置） =====================
   * 弹窗（#dialog 系列）：v6 全屏列表风，返回钮绝对定位盖 header；SS 重开时自会清 hidden
   * 三面板（场景/外观/浮层/设置）：注入 sd-sheet-header + MutationObserver 钳位（见文件头红线 2/3）
   */
  function watchDialogs() {
    const decorate = () => {
      document.querySelectorAll('#dialog, [id$="-dialog"]').forEach(d => {
        if (d.id === 'scene-panel') return;
        addCloseBtn(d, () => { d.classList.add('pcui-hidden'); d.style.display = 'none'; });
        // 重开时恢复可见（SS 自己会移除 hidden/display）
        new MutationObserver(() => {
          if (!d.classList.contains('pcui-hidden') && d.style.display === 'none') d.style.display = '';
        }).observe(d, { attributes:true, attributeFilter:['class','style'] });
      });
      // v6.3：外观/浮层面板——SS 原生打开时会内联写 top 锚定定位，把全屏面板顶出屏幕（真机 top:-376）；
      // 可见时强制钳位回原点，并注入与场景页同款头部（返回钮+标题）
      [['appearance-panel','外观','right-toolbar-appearance','appearancePanel'], ['overlays-panel','浮层','right-toolbar-overlays','overlaysPanel'], ['settings-panel','设置','right-toolbar-settings','settingsPanel']].forEach(function(def){
        var p = document.getElementById(def[0]);
        if (!p || p.querySelector(':scope > .sd-sheet-header')) return;
      // v32：设置面板注入悬浮窗透明度滑条（默认 0.6，存 localStorage）
      if (def[0] === 'settings-panel') (function injectAlpha(){
        if (p.querySelector('#sd-alpha-row')) return;
        const cur = (parseFloat(document.documentElement.style.getPropertyValue('--sd-alpha')) || SD_ALPHA_DEFAULT) * 100;
        const row = makeShell(
          '<span class="sd-alpha-lab">悬浮窗透明度</span>' +
          '<input id="sd-alpha-slider" type="range" min="20" max="100" step="5">' +
          '<span class="sd-alpha-val"></span>', 'sd-alpha-row');
        row.id = 'sd-alpha-row';
        const slider = row.querySelector('#sd-alpha-slider');
        const val = row.querySelector('.sd-alpha-val');
        slider.value = String(Math.round(cur));
        val.textContent = Math.round(cur) + '%';
        slider.addEventListener('pointerdown', function(e){ e.stopPropagation(); });
        slider.addEventListener('input', function(){
          const a = applySdAlpha((+slider.value) / 100);
          val.textContent = Math.round(a * 100) + '%';
        });
        const first = p.querySelector(':scope > .pcui-element');
        p.insertBefore(row, first || null);
      })();
        var hd = makeShell('<span class="sd-back-btn">‹ 返回</span><span class="sd-sheet-title">' + def[1] + '</span>', 'sd-sheet-header');
        p.insertBefore(hd, p.firstChild);
        hd.querySelector('.sd-back-btn').addEventListener('pointerdown', function(e){ e.stopPropagation(); });
        // v19：必须走 SS 事件，不能直接改 DOM。直接改 DOM 会让 SS 内部的
        // this.hidden 停在 false，下次点工具栏按钮时 toggleVisible 只是把
        // 内部状态改成隐藏，界面毫无反应，看起来就是「只能打开一次」。
        hd.querySelector('.sd-back-btn').onclick = function(e){
          e.stopPropagation();
          var sc = window.scene;
          var handled = false;
          if (sc && sc.events && def[3]) {
            try { sc.events.fire(def[3] + '.setVisible', false); handled = true; } catch (err) {}
          }
          if (!handled) {
            p.classList.add('pcui-hidden');
            p.style.display = 'none';
          }
          var tb = document.getElementById(def[2]);
          if (tb && tb.classList) tb.classList.remove('active');
        };
        new MutationObserver(function(){
          if (p.classList.contains('pcui-hidden')) return;
          // 清掉我们自己关面板时留下的内联 display:none。不清的话 computed
          // 永远是 none，下面的钳位永不执行，面板也就再也打不开了。
          if (p.style.display === 'none') p.style.display = '';
          // SS 内联锚定定位钳位：可见时强制全屏原点
          p.style.position = 'fixed'; p.style.left = '0'; p.style.top = '0';
          p.style.right = 'auto'; p.style.bottom = 'auto'; p.style.transform = 'none';
          p.style.width = '100%'; p.style.height = '100%'; p.style.zIndex = '1300';
        }).observe(p, { attributes:true, attributeFilter:['class','style'] });
      });
      const sp = document.getElementById('scene-panel');      if (sp && !sp.querySelector(':scope > .sd-sheet-header')) {
        // v6：全屏风头部——左上角返回 + 标题；原三按钮保留在下方 panel-header 行
        const hd = makeShell('<span class="sd-back-btn">‹ 返回</span><span class="sd-sheet-title">资产列表</span>', 'sd-sheet-header');
        sp.insertBefore(hd, sp.firstChild);
        hd.querySelector('.sd-back-btn').addEventListener('pointerdown', e => e.stopPropagation());
        hd.querySelector('.sd-back-btn').onclick = (e) => {
          e.stopPropagation();
          document.body.classList.remove('sd-scene-open');
          const sb = document.querySelector('[data-role="scene-toggle"]');
          if (sb) sb.classList.remove('sd-active');
        };
        // v10：人偶列表（分镜工具统一对象页）：人偶与泼溅同页管理
        const slc = sp.querySelector('.splat-list-container');
        if (slc && !sp.querySelector('#sd-puppet-list')) {
          const pup = makeShell('', 'sd-puppet-list');
          pup.id = 'sd-puppet-list';
          slc.parentNode.insertBefore(pup, slc);
        }
      }
    };
    decorate();
    new MutationObserver(decorate).observe(document.body, { childList:true, subtree:true });
  }

  // v3：原菜单条隐藏；#menu 搬到 body 下（修复祖先链叠层导致面板被画布压住不可见），
  // checkEvent 用 DOM contains 判断，搬移不影响语义；顶部 dock 挂进 #menu，点按钮不会触发全局隐藏
  function hideMenuBar(menuDock) {
    const bar = document.getElementById('menu-bar');
    if (bar) bar.style.display = 'none';
    const menu = document.getElementById('menu');
    if (menu) {
      menu.classList.add('sd-menu-root');
      document.body.appendChild(menu);
      if (menuDock) menu.appendChild(menuDock);
    }
  }

  let msgTimer, msgEl;
  function showMsg(t) {
    if (!msgEl) { msgEl = document.createElement('div'); msgEl.id='sd-msg'; document.body.appendChild(msgEl); }
    msgEl.textContent = t; msgEl.style.opacity = 1;
    clearTimeout(msgTimer); msgTimer = setTimeout(()=>msgEl.style.opacity=0, 900);
  }

  // v11：场景浮层开关（原顶栏场景按钮逻辑，现由导演台面板的场景按钮调用）
  function toggleSceneSheet() {
    const open = document.body.classList.toggle('sd-scene-open');
    const sb = document.querySelector('[data-role="scene-toggle"]');
    if (sb) sb.classList.toggle('sd-active', open);
    const spPanel = document.getElementById('scene-panel');
    if (spPanel) {
      if (open) {
        spPanel.style.cssText += ';position:fixed!important;left:0!important;top:0!important;width:100%!important;height:100%!important;max-width:100%!important;max-height:100%!important;inset:0!important;z-index:1300!important;';;
      } else {
        spPanel.style.cssText = spPanel.style.cssText.replace(/;?position:fixed!important;left:0!important[\s\S]*?z-index:1300!important;/g, ';');
      }
    }
    if (open && window.__renderPuppetList) {
      window.__renderPuppetList();
      setTimeout(scrollSelectedPuppetIntoView, 60);
      setTimeout(scrollSelectedPuppetIntoView, 320);
    }
  }

  // v31：打开场景页时隐藏 SS 原生泼溅列表（老板真机反馈：样式不一致、
  // 删除走它的 showPopup 确认框）。我们注入的统一泼溅行已接管展示与删除。
  // 只在面板打开期间隐藏，返回时恢复，不动 SS 源码。
  const styleNativeSplatList = document.createElement('style');
  styleNativeSplatList.textContent =
    'body.sd-scene-open .splat-list-container { display:none !important; }';
  document.head.appendChild(styleNativeSplatList);

  /* ===================== v10 场景页人偶列表 =====================
   * 人偶行：点行选中（进 SS 变换/撤销管线）、眼睛切显隐、锁切禁止选中、垃圾桶删（走 undo）。
   * 数据源 window.__director.listPuppets()；director-state 事件驱动重绘。
   */
  function renderPuppetList() {
    const host = document.getElementById('sd-puppet-list');
    if (!host) return;
    const d = window.__director;
    const list = (d && d.listPuppets) ? d.listPuppets() : [];
    const props = (d && d.listProps) ? d.listProps() : [];
    const splats = (d && d.listSplats) ? d.listSplats() : [];
    host.innerHTML = '';
    if (!list.length && !props.length && !splats.length) return;
    if (list.length) {
      const title = makeShell('<span class="sd-pup-title">人偶</span>', 'sd-pup-head');
      host.appendChild(title);
    }
    list.forEach((p) => {
      const row = makeShell(
        '<span class="sd-pup-name">🧍 ' + p.name + (p.clipLabel ? ' · ' + p.clipLabel : '') + (p.playing ? ' ▶' : '') + '</span>' +
        '<span class="sd-pup-cg" title="改绑角色卡（遮罩导出用）">🎭</span>' +
        '<span class="sd-pup-eye" title="显示/隐藏">' + (p.visible ? '👁' : '🚫') + '</span>' +
        '<span class="sd-pup-lock" title="禁止选中">' + (p.locked ? '🔒' : '🔓') + '</span>' +
        '<span class="sd-pup-del" title="删除">🗑</span>',
        'sd-pup-row' + (p.selected ? ' sd-pup-sel' : '') + (p.locked ? ' sd-pup-locked' : ''));
      row.addEventListener('click', (e) => {
        e.stopPropagation();
        const dd = window.__director;
        if (!dd) return;
        if (e.target.classList.contains('sd-pup-cg')) {
          dd.selectPuppetById(p.id);
          openRebindSheet();
        } else if (e.target.classList.contains('sd-pup-eye')) {
          dd.setPuppetVisible(p.id, !p.visible);
        } else if (e.target.classList.contains('sd-pup-lock')) {
          dd.setPuppetLocked(p.id, !p.locked);
        } else if (e.target.classList.contains('sd-pup-del')) {
          dd.deletePuppetById(p.id);
        } else if (p.locked) {
          showMsg('该对象已禁止选中，先解锁');
        } else {
          dd.selectPuppetById(p.id);
        }
        renderPuppetList();
      });
      host.appendChild(row);
    });

    // v13 道具行：与泼溅/人偶同一套点选 + 撤销删除
    if (props.length) {
      const h2 = makeShell('<span class="sd-pup-title">道具</span>', 'sd-pup-head');
      host.appendChild(h2);
      props.forEach((pr) => {
        const row = makeShell(
          '<span class="sd-pup-name">📦 ' + pr.name + '</span>' +
          '<span class="sd-pup-lock" title="禁止选中">' + (pr.locked ? '🔒' : '🔓') + '</span>' +
          '<span class="sd-pup-del" title="删除">🗑</span>',
          'sd-pup-row' + (pr.selected ? ' sd-pup-sel' : '') + (pr.locked ? ' sd-pup-locked' : ''));
        row.addEventListener('click', (e) => {
          e.stopPropagation();
          const dd = window.__director;
          if (!dd) return;
          if (e.target.classList.contains('sd-pup-lock')) dd.setPropLocked(pr.id, !pr.locked);
          else if (e.target.classList.contains('sd-pup-del')) dd.deletePropById(pr.id);
          else if (pr.locked) showMsg('该对象已禁止选中，先解锁');
          else dd.selectPropById(pr.id);
          renderPuppetList();
        });
        host.appendChild(row);
      });
    }

    // v30 #4：泼溅行——与道具/人偶同一套样式；删除直接删（不再弹确认框）
    if (splats.length) {
      const h3 = makeShell('<span class="sd-pup-title">泼溅</span>', 'sd-pup-head');
      host.appendChild(h3);
      splats.forEach((sp) => {
        const row = makeShell(
          '<span class="sd-pup-name">🌫 ' + sp.name + '</span>' +
          '<span class="sd-pup-eye" title="显示/隐藏">' + (sp.visible ? '👁' : '🚫') + '</span>' +
          '<span class="sd-pup-del" title="删除">🗑</span>',
          'sd-pup-row' + (sp.selected ? ' sd-pup-sel' : ''));
        row.addEventListener('click', (e) => {
          e.stopPropagation();
          const dd = window.__director;
          if (!dd) return;
          if (e.target.classList.contains('sd-pup-eye')) {
            dd.setSplatVisibleByIndex(sp.index, !sp.visible);
          } else if (e.target.classList.contains('sd-pup-del')) {
            dd.deleteSplatByIndex(sp.index);
            showMsg('已删除泼溅');
          } else {
            dd.selectSplatByIndex(sp.index);
          }
          renderPuppetList();
        });
        host.appendChild(row);
      });
    }
  }
  document.addEventListener('director-state', () => {
    if (document.body.classList.contains('sd-scene-open')) renderPuppetList();
  });
  /* v160 老板 10:11：人偶列表渲染后把选中行滚进可视区 */
  function scrollSelectedPuppetIntoView() {
    const host = document.getElementById('sd-puppet-list');
    if (!host) return;
    const row = host.querySelector('.sd-pup-row.sd-pup-sel');
    if (row && row.scrollIntoView) {
      try { row.scrollIntoView({ block: 'center', inline: 'nearest' }); } catch (eSIV) { row.scrollIntoView(); }
    }
  }
  // 场景按钮打开时也刷一次（render 由 sceneBtn onclick 触发）
  window.__renderPuppetList = renderPuppetList;

  /* ===================== 工具激活让位（v13） =====================
   * 测量等 SS 工具激活时自带底部工具条（select-toolbar），与我们的底栏抢空间。
   * 监听 tool.activated / tool.deactivated，把底栏整体让位（隐藏），退出工具后恢复；
   * 只影响底栏，顶栏/右栏不动。
   */
  let toolWatchBound = false;
  function bindToolWatch() {
    if (toolWatchBound) return;
    const scene = window.scene;
    if (!scene || !scene.events) return;
    toolWatchBound = true;
    // v16: 只给「真的自带底部工具条」的工具让位（测量/框选/涂抹等）。
    // 移动/旋转/缩放 是纯 gizmo 工具，本来没有底部工具条；以前对它们也让位，
    // 底栏一隐藏，而「变换」按钮就在底栏里 —— 于是再也点不回来。
    const hasBottomToolbar = () => [...document.querySelectorAll('.select-toolbar')].some((el) => {
      if (el.closest('.sd-sub-wrap')) return false;          // 我们自己的浮层不算数
      const cs = getComputedStyle(el);
      return cs.display !== 'none' && cs.visibility !== 'hidden' && el.offsetParent !== null;
    });
    const apply = () => document.body.classList.toggle('sd-tool-yield', hasBottomToolbar());
    // 工具条是工具内部异步显示/隐藏的，补两帧再算一次
    const reapply = () => requestAnimationFrame(() => requestAnimationFrame(apply));
    const sync = () => { apply(); reapply(); };
    scene.events.on('tool.activated', sync);
    scene.events.on('tool.deactivated', sync);
    scene.events.on('tool.deactivate', sync);
  }

  /* ===================== 启动 ===================== */

  addEventListener('resize', () => docks.forEach(st => { st.freePos = null; applyDockPos(st); closeAll(st); }));

  // 启动：先藏原工具条，再建 dock
  const style = document.createElement('style');
  style.textContent = '#bottom-toolbar,#right-toolbar{display:none!important}';
  document.head.appendChild(style);
  DOCKS.forEach(d => buildDock(d));
  hideMenuBar(docks.find(s => s.def.menuOptions)?.dock);
  watchDialogs();
  document.body.classList.add('sd-docks-ready');
  bindToolWatch();
  // 场景对象可能在 dock 构建后才就绪，轮询兜底一次
  if (!toolWatchBound) {
    let n = 0;
    const t = setInterval(() => { bindToolWatch(); if (toolWatchBound || ++n > 60) clearInterval(t); }, 500);
  }
});
})();

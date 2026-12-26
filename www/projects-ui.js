/* 摸鱼台（SuperSplat fork）APK —— 工程管理界面层（双页 UI）
 *
 *   工程页（全屏）↔ 编辑器页（原 SuperSplat 场景，不动其布局）
 *
 * 编辑器页只加一条左上角的「保存 / 返回」小条 —— 场景本身的工具栏、
 * 底栏、右栏全部保持原样，这是老板明确要求的边界。
 *
 * 依赖：fflate.js（zip）、projects.js（window.__projectLogic）
 * 引擎侧：window.__director.projectSnapshot / restoreProject / projectModel / projectPropFiles
 */
(function () {
    'use strict';

    var L = window.__projectLogic;
    if (!L) { console.error('[projects] __projectLogic 未加载'); return; }

    // 延迟取存储：Capacitor 的平台判定在原生注入完成后才可靠
    function store() { return L.store(); }

    var currentProject = null;      // 当前打开的项目名
    var lastSavedSnapshot = null;   // 最近一次保存的快照（脏检查用）
    var busy = false;

    /* v66：三维能力闸门。engine-gate.js 探测 WebGPU 适配器，拿不到就不加载引擎；
     * 此时图片 / 视频 / 音频照常可用，只有 3D 工程要给出明确拒绝而不是白屏。 */
    function no3d() {
        var g = window.__engineGate;
        if (window.__NO_3D) return true;
        return !!(g && g.probed && !g.supported);
    }
    /* v68：3D 工程在无 WebGPU 机器上不该「建不了」。
     * 编辑器初始化路径（ProjectedSplatRenderer → StorageBuffer）确实要 WebGPU，
     * 但建工程、往场景里摆人偶/道具、存回 project.json 全是纯实体变换 + 字节写盘，
     * WebGL2 下跑得动（v68 的 viewer.html 就是这套）。
     * 所以：没有 WebGPU 也允许建 3D 工程，建完直接进场景工作台。 */
    function canCreate3D() { return true; }
    function no3dReason() {
        var g = window.__engineGate;
        if (g && g.reason) return g.reason;
        return '本机不支持 WebGPU，三维导演台无法运行';
    }

    /* ===================== DOM ===================== */

    var page, listEl, emptyEl, barEl, toastEl, crumbEl, gbarEl, cancelBtn, gateBadge;
    var cgBtn, marksBtn, sceneBtn; /* v101b MYT-0007：顶栏卡组/导出钮；v134 MYT-0012 场景组钮（showEditorPage 按 mode 显隐） */

    function el(tag, cls, text) {
        var e = document.createElement(tag);
        if (cls) e.className = cls;
        if (text != null) e.textContent = text;
        return e;
    }

    function build() {
        // ---- 工程页 ----
        page = el('div', 'pj-page');
        page.id = 'pjPage';

        var head = el('div', 'pj-head');
        head.appendChild(el('div', 'pj-title', '工程'));
        /* v151 老板 12-20：顶栏只留三个按钮，顺序 = 新建 / 资产库 / 工具；
         * 解压和日志收进「工具」弹层（原两个常驻按钮撤下，功能不回归）。 */
        var toolBtn = el('button', 'pj-new', '🧰 工具');
        /* v44 解压中心：入口移入工具弹层 */
        var extBtn = el('button', 'pj-dlg-btn', '🗜️ 解压');
        extBtn.addEventListener('click', function () {
            closeTools();
            if (window.__extract) window.__extract.open();
        });
        /* v58：全局角色卡库入口（顶栏第二位） */
        /* v59i：真机排障日志（[pj] 前缀，与 [av]/[cg] 同 DebugLog 通道）。 */
        function dlog(msg) {
            try {
                var cap = window.Capacitor;
                var p = cap && cap.Plugins && cap.Plugins.DebugLog;
                if (p && p.append) {
                    var r = p.append({ text: '[pj] ' + msg });
                    if (r && r.catch) r.catch(function () { });
                }
            } catch (e) { }
        }
        /* v134 MYT-0012 F-06：主页按钮改「资产库」，角色卡移入资产库（原功能不回归） */
        var ccBtn = el('button', 'pj-new pj-ext-btn', '📦 资产库');
        ccBtn.addEventListener('click', function () {
            try {
                dlog('📦 资产库 clicked: ASSETS_UI=' + typeof window.ASSETS_UI);
                if (!window.ASSETS_UI || !window.ASSETS_UI.open) { dlog('📦 ABORT: module undefined'); return; }
                window.ASSETS_UI.open();
                dlog('📦 open() returned');
            } catch (e) {
                dlog('📦 CLICK ERROR: ' + (e && e.message || e));
                try { toast('资产库打开失败：' + e.message); } catch (e2) { }
            }
        });
        /* v151：工具弹层（解压 + 日志）。build 时就建好，保证 #pjDebugBtn
         * 一直存在（probe-v44 等旧检查依赖它）；只是默认隐藏。 */
        var toolsDlg = el('div', 'pj-dlg-mask');
        var toolsBox = el('div', 'pj-dlg');
        toolsBox.appendChild(el('div', 'pj-dlg-title', '🧰 工具'));
        var toolsRow = el('div', 'pj-dlg-row');
        toolsRow.style.justifyContent = 'center';
        var dbgBtn = el('button', 'pj-dlg-btn', '🐞 日志');
        dbgBtn.id = 'pjDebugBtn';
        dbgBtn.addEventListener('click', function () {
            closeTools();
            if (window.__extract) window.__extract.debugOpen();
        });
        if (window.__MOYUTAI_RELEASE === true) dbgBtn.style.display = 'none';
        toolsRow.appendChild(extBtn);
        toolsRow.appendChild(dbgBtn);
        toolsBox.appendChild(toolsRow);
        var toolsClose = el('button', 'pj-dlg-btn', '关闭');
        toolsClose.addEventListener('click', closeTools);
        toolsBox.appendChild(toolsClose);
        toolsDlg.appendChild(toolsBox);
        document.body.appendChild(toolsDlg);
        function closeTools() { toolsDlg.classList.remove('open'); }
        toolsDlg.addEventListener('click', function (ev) { if (ev.target === toolsDlg) closeTools(); });
        toolBtn.addEventListener('click', function () { toolsDlg.classList.add('open'); });
        var newBtn = el('button', 'pj-new', '＋ 新建');
        newBtn.addEventListener('click', function () { openNewDialog(); });
        /* v151：顶栏顺序 = 新建 / 资产库 / 工具（老板 12-20） */
        head.appendChild(newBtn);
        head.appendChild(ccBtn);
        head.appendChild(toolBtn);
        page.appendChild(head);

        /* v66：三维不可用时的顶栏徒标（不影响图片 / 视频 / 音频工作） */
        gateBadge = el('div', 'pj-gate-badge', '');
        gateBadge.style.cssText = 'display:none;align-items:center;gap:6px;margin:0 12px 8px;' +
            'padding:7px 10px;border-radius:9px;font-size:0.78rem;line-height:1.45;' +
            'color:#ffcd85;background:rgba(255,180,84,0.09);border:1px solid rgba(255,180,84,0.28)';
        page.appendChild(gateBadge);

        listEl = el('div', 'pj-list');
        page.appendChild(listEl);

        /* v52：分组管理 —— 路径条 / 底部操作条 / 多选取消钮 */
        crumbEl = el('div', 'pj-crumb');
        crumbEl.style.display = 'none';
        page.appendChild(crumbEl);

        emptyEl = el('div', 'pj-empty');
        emptyEl.innerHTML = '<div class="pj-empty-ico">📁</div><div>还没有工程</div>' +
            '<div class="pj-empty-sub">点右上角「新建」开始</div>';
        page.appendChild(emptyEl);

        gbarEl = el('div', 'pj-gbar');
        var gNewBtn = el('button', 'pj-gbar-btn', '📁 新建分组');
        gNewBtn.addEventListener('click', function () { onGroupNewClick(); });
        var gMoveBtn = el('button', 'pj-gbar-btn', '📦 移动到分组');
        gMoveBtn.addEventListener('click', function () { onGroupMoveClick(); });
        gbarEl.appendChild(gNewBtn);
        gbarEl.appendChild(gMoveBtn);
        page.appendChild(gbarEl);

        cancelBtn = el('button', 'pj-cancel', '✕ 取消选择');
        cancelBtn.style.display = 'none';
        cancelBtn.addEventListener('click', function () { setMulti(false); toast('已退出多选'); });
        page.appendChild(cancelBtn);


        document.body.appendChild(page);

        // ---- 编辑器页顶部小条 ----
        barEl = el('div', 'pj-bar');
        var saveBtn = el('button', 'pj-bar-btn', '💾 保存');
        saveBtn.addEventListener('click', function () { saveProject(); });
        /* v101b MYT-0007：卡组按钮进顶栏（老板 21:20 裁定 1：保存/返回那组）
         * v153 老板 12-22：这三个按钮独立成「标记分组」停靠组（默顶部、可拖/可收起），
         * 名称简化为 角色 / 场景 / 导出；data-marks-btn 让 dock.js 把它们挪到新组，
         * 保存/返回 继续留在顶部菜单停靠栏。 */
        cgBtn = el('button', 'pj-bar-btn', '🎭 角色');
        cgBtn.setAttribute('data-marks-btn', 'role');
        cgBtn.addEventListener('click', function () { openGroupPickerBar(); });
        /* v134 MYT-0012 F-08：3D 工程绑定场景资产组（存 moyutai-scene-sg-<工程>，marks 导出同批带出） */
        sceneBtn = el('button', 'pj-bar-btn', '🏞 场景');
        sceneBtn.setAttribute('data-marks-btn', 'scene');
        sceneBtn.addEventListener('click', function () { openScenePickerBar(); });
        /* v101 MYT-0007：3D 场景 marks 导出（卡组绑定后一键出遮罩包） */
        marksBtn = el('button', 'pj-bar-btn', '⬇ 导出');
        marksBtn.setAttribute('data-marks-btn', 'export');
        marksBtn.addEventListener('click', function () { onExportMarksClick(); });
        var backBtn = el('button', 'pj-bar-btn', '← 返回');
        backBtn.addEventListener('click', function () { backToProjects(); });
        /* v116 老板裁定：保存、返回放第一、第二位；选择角色卡、导出标记成果靠后 */
        barEl.appendChild(saveBtn);
        barEl.appendChild(backBtn);
        barEl.appendChild(cgBtn);
        barEl.appendChild(sceneBtn);
        barEl.appendChild(marksBtn);
        document.body.appendChild(barEl);
        // 条子建好后补两帧再量一次：字体/安全区会改变它的高度
        requestAnimationFrame(function () { requestAnimationFrame(syncEditorBar); });

        // ---- 提示 ----
        toastEl = el('div', 'pj-toast');
        document.body.appendChild(toastEl);

        // ---- 新建对话框 ----
        buildNewDialog();
        // ---- 退出对话框 ----
        buildExitDialog();
    }

    var toastTimer = null;
    function toast(msg) {
        toastEl.textContent = msg;
        toastEl.classList.add('show');
        clearTimeout(toastTimer);
        toastTimer = setTimeout(function () { toastEl.classList.remove('show'); }, 2200);
    }

    /* ---------- 全局等待层（v30：打开/保存大工程耗时数秒到数十秒，
     * 没有反馈时界面像卡死；轻量遮罩 + 旋转圈 + 阶段文字） ---------- */
    var waitEl = null, waitTextEl = null;
    function showWait(msg) {
        if (!waitEl) {
            waitEl = el('div', 'pj-wait');
            var box = el('div', 'pj-wait-box');
            box.appendChild(el('div', 'pj-wait-spin'));
            waitTextEl = el('div', 'pj-wait-text');
            box.appendChild(waitTextEl);
            waitEl.appendChild(box);
            document.body.appendChild(waitEl);
        }
        waitTextEl.textContent = msg;
        requestAnimationFrame(function () { waitEl.classList.add('show'); });
    }
    function setWait(msg) { if (waitTextEl) waitTextEl.textContent = msg; }
    function hideWait() { if (waitEl) waitEl.classList.remove('show'); }

    /* ---------- 新建对话框 ---------- */

    var newDlg, newInput, newMode = 'model';

    function buildNewDialog() {
        newDlg = el('div', 'pj-dlg-mask');
        var box = el('div', 'pj-dlg');
        box.appendChild(el('div', 'pj-dlg-title', '新建工程'));
        // v45：模式三选一（R4，默认 3D 模型）；v49 扩为四选一（+图片）
        var modeRow = el('div', 'pj-mode-row');
        var modes = [['model', '🔮 3D 模型'], ['video', '🎬 视频'], ['audio', '🎵 音频'], ['image', '🖼 图片']];
        modes.forEach(function (m) {
            var b = el('button', 'pj-mode' + (m[0] === newMode ? ' on' : ''), m[1]);
            b.addEventListener('click', function () {
                newMode = m[0];
                modeRow.querySelectorAll('.pj-mode').forEach(function (x) { x.classList.remove('on'); });
                b.classList.add('on');
            });
            modeRow.appendChild(b);
        });
        box.appendChild(modeRow);
        /* v66：3D 不可用时的提示条（内容在 openNewDialog / 创建时动态刷新） */
        var gateHint = el('div', 'pj-gate-hint', '');
        gateHint.style.cssText = 'display:none;font-size:0.78rem;line-height:1.5;color:#ffb454;' +
            'background:rgba(255,180,84,0.08);border:1px solid rgba(255,180,84,0.3);' +
            'border-radius:8px;padding:7px 9px;margin-bottom:0.6rem';
        box.appendChild(gateHint);

        newInput = el('input', 'pj-input');
        newInput.type = 'text';
        newInput.placeholder = '工程名称';
        newInput.maxLength = 50;
        box.appendChild(newInput);

        var hint = el('div', 'pj-dlg-hint', '');
        box.appendChild(hint);

        var row = el('div', 'pj-dlg-row');
        var cancel = el('button', 'pj-dlg-btn', '取消');
        var ok = el('button', 'pj-dlg-btn pj-primary', '创建');
        row.appendChild(cancel);
        row.appendChild(ok);
        box.appendChild(row);
        newDlg.appendChild(box);
        document.body.appendChild(newDlg);

        function close() { newDlg.classList.remove('open'); }
        cancel.addEventListener('click', close);
        newDlg.addEventListener('click', function (e) { if (e.target === newDlg) close(); });

        /* v59kb：同名报已存在前，先看工程目录是否真的还在。
         * 删除流程任何竞态残留的注册表条目（目录已没了）自动清理并放行重建。 */
        var submit = function () {
            var v = L.validateProjectName(newInput.value);
            if (!v.ok) {
                hint.textContent = v.reason;
                return;
            }
            /* v66：3D 工程在没 WebGPU 的机器上建了也打不开，直接拦在门口说清楚 */
            /* v68：改成放行——建完进只读/摆放工作台（WebGL2 就够了），
             * 不再以「没有编辑器」为由禁止创建。 */
            var reg = L.loadRegistry();
            var dup = (reg.projects || []).filter(function (p) { return p.name === v.name; })[0];
            if (dup) {
                var pdir = L.pathsFor(v.name);
                store().stat(pdir.meta).then(function (st) {
                    if (st) {
                        hint.textContent = '工程「' + v.name + '」已存在';
                    } else {
                        /* 目录已删，注册表条目是残留 → 自愈 */
                        L.saveRegistry(L.removeProject(reg, v.name));
                        pjDlog('dup ghost cleaned: ' + v.name);
                        close();
                        createProject(v.name, newMode);
                    }
                }).catch(function () {
                    hint.textContent = '工程「' + v.name + '」已存在';
                });
                return;
            }
            close();
            createProject(v.name, newMode);
        };
        ok.addEventListener('click', submit);
        newInput.addEventListener('keydown', function (e) { if (e.key === 'Enter') submit(); });
    }

    function openNewDialog() {
        newInput.value = '';
        // v45：每次打开重置为默认 3D（R4「默认」语义；同时消除模块状态残留，探针确定性）
        newMode = 'model';
        newDlg.querySelectorAll('.pj-mode').forEach(function (x, i) { x.classList.toggle('on', i === 0); });
        newDlg.querySelector('.pj-dlg-hint').textContent = '';
        syncGateHint();
        newDlg.classList.add('open');
        setTimeout(function () { newInput.focus(); }, 60);
    }

    /* v66：把“本机没有 WebGPU”的提醒同步到新建对话框；探测未完成时先不吓人 */
    function syncGateHint() {
        var g = newDlg && newDlg.querySelector('.pj-gate-hint');
        if (!g) return;
        if (no3d()) {
            /* v68：不再说「不能建 3D」，改成说清「建完进哪个工作台」 */
            g.textContent = 'ℹ ' + no3dReason() + '；3D 工程仍可新建，会进入场景工作台（只读查看 + 摆放人偶/道具）。';
            g.style.display = 'block';
            /* v68：3D 模式不再置灰 —— 能建、能摆、能存盘 */
            newDlg.querySelectorAll('.pj-mode').forEach(function (x, i) {
                x.classList.remove('pj-mode-off');
            });
        } else {
            g.style.display = 'none';
            newDlg.querySelectorAll('.pj-mode').forEach(function (x) {
                x.classList.remove('pj-mode-off');
            });
        }
    }

    /* ---------- 退出对话框 ---------- */

    var exitDlg;

    function buildExitDialog() {
        exitDlg = el('div', 'pj-dlg-mask');
        var box = el('div', 'pj-dlg');
        box.appendChild(el('div', 'pj-dlg-title', '还有未保存的修改'));
        box.appendChild(el('div', 'pj-dlg-hint', '返回工程列表前要怎么处理？'));

        var col = el('div', 'pj-dlg-col');
        var save = el('button', 'pj-dlg-btn pj-primary', '保存并返回');
        var discard = el('button', 'pj-dlg-btn', '直接返回');
        var cancel = el('button', 'pj-dlg-btn', '取消');
        col.appendChild(save);
        col.appendChild(discard);
        col.appendChild(cancel);
        box.appendChild(col);
        exitDlg.appendChild(box);
        document.body.appendChild(exitDlg);

        cancel.addEventListener('click', function () { exitDlg.classList.remove('open'); });
        exitDlg.addEventListener('click', function (e) { if (e.target === exitDlg) exitDlg.classList.remove('open'); });

        save.addEventListener('click', async function () {
            exitDlg.classList.remove('open');
            var ok = await saveProject();
            if (ok) showProjectsPage();
        });
        discard.addEventListener('click', function () {
            exitDlg.classList.remove('open');
            showProjectsPage();
        });
    }

    /* ===================== 页面切换 ===================== */

    function showProjectsPage() {
        currentProject = null;
        window.__sceneProjectName = null;
        lastSavedSnapshot = null;
        page.classList.add('open');
        barEl.classList.remove('open');
        document.body.classList.remove('sd-marks-on');   /* v153：工程列表页藏标记分组 */
        syncEditorBar();
        refreshList();
    }

    function showEditorPage() {
        page.classList.remove('open');
        barEl.classList.add('open');
        /* v101b MYT-0007：卡组/导出按钮只对 3D（model）工程亮——音视频/图片工程路由走了 AV/IMG，到不了这里，护一手 */
        var isModel = projectModeOf(currentProject) === 'model';
        /* v153：三个标记按钮已独立成「标记分组」停靠组（默顶部），整组随 3D 工程显隐 */
        document.body.classList.toggle('sd-marks-on', isModel);
        if (cgBtn) cgBtn.style.display = '';
        if (marksBtn) marksBtn.style.display = '';
        if (sceneBtn) sceneBtn.style.display = '';
        syncEditorBar();
    }

    /* 保存/返回小条的位置是固定的（左上角）。停靠区要绕开它，但不能反过来
     * 挤动这条按钮，所以这里把条子的底边实测出来写进 CSS 变量，由 dock.css
     * 让顶部/左右停靠区自己让位。
     * 只在编辑页（条子可见）时生效：body.sd-has-bar 是开关。 */
    function syncEditorBar() {
        // 模块加载时 rAF 就会跑一次，而 barEl 是在 init() 里才创建的，
        // 这里必须护一下，否则读 null.classList 直接抛错（会污染整页运行时）。
        if (!barEl || !document.body) return;
        var on = barEl.classList.contains('open');
        document.body.classList.toggle('sd-has-bar', on);
        if (!on) {
            document.body.style.removeProperty('--sd-bar-bottom');
            return;
        }
        // 先让布局落定再量，否则拿到的是上一次的尺寸
        var r = barEl.getBoundingClientRect();
        var bottom = r.bottom > 0 ? r.bottom + 8 : 0;
        // v34：条子被 dock 收编后 display:none，量到零矩形 —— 旧变量必须清掉，
        // 否则左右停靠区还按旧值避让一个已经不存在的条子
        if (bottom) document.body.style.setProperty('--sd-bar-bottom', bottom + 'px');
        else document.body.style.removeProperty('--sd-bar-bottom');
    }
    addEventListener('resize', syncEditorBar);
    addEventListener('orientationchange', syncEditorBar);

    /* ===================== v52 分组管理 ===================== */

    var curGroup = '';        /* 当前浏览的分组 id，'' = 根 */
    var multiMode = false;    /* 多选模式 */
    var selSet = {};          /* key -> true；工程 'p:名'，分组 'g:id' */

    function selKeys() { return Object.keys(selSet); }
    function selCount() { return selKeys().length; }

    function selNodes() {
        return selKeys().map(function (k) {
            return k.charAt(0) === 'p' ? { type: 'project', name: k.slice(2) } : { type: 'group', id: k.slice(2) };
        });
    }

    function setMulti(on) {
        multiMode = on;
        if (!on) selSet = {};
        if (cancelBtn) cancelBtn.style.display = on ? 'flex' : 'none';
        if (gbarEl) gbarEl.classList.toggle('multi', on);
        refreshList();
    }

    function toggleSel(key) {
        if (selSet[key]) delete selSet[key]; else selSet[key] = true;
        refreshList();
    }

    /* ---------- v52：新建分组 / 移动到分组 ---------- */

    function ensureMultiOrToast() {
        /* 老板规则：非多选点按钮 → 自动进入多选模式 */
        if (!multiMode) { setMulti(true); toast('已进入多选，选好后点本按钮执行'); return false; }
        if (!selCount()) { toast('先长按选择要处理的节点'); return false; }
        return true;
    }

    function onGroupNewClick() {
        if (!ensureMultiOrToast()) return;
        var G = window.__groups;
        var reg = L.loadRegistry();
        var input = prompt('在「' + G.pathText(reg, curGroup) + '」下新建分组：', '新建分组');
        if (input == null) return;
        var made = G.createGroupWithNodes(reg, input, curGroup, selNodes());
        if (!made.ok) { toast('新建分组失败：' + made.reason); return; }
        L.saveRegistry(reg);
        setMulti(false);
        toast('已创建「' + input + '」并放入 ' + selCount() + ' 个节点');
        refreshList();
    }

    function onGroupMoveClick() {
        if (!ensureMultiOrToast()) return;
        openMoveDialog();
    }

    /* 目标路径选择弹窗（层级列表 + 确认移动） */
    var moveDlg = null, moveTarget = '', moveListEl = null, movePathEl = null;

    function ensureMoveDlg() {
        if (moveDlg) return;
        moveDlg = el('div', 'pj-move-dlg');
        var box = el('div', 'pj-move-box');
        movePathEl = el('div', 'pj-move-path', '');
        moveListEl = el('div', 'pj-move-list', '');
        var row = el('div', 'pj-move-btns');
        var cancelB = el('button', 'pj-move-btn', '取消');
        cancelB.addEventListener('click', function () { moveDlg.classList.remove('open'); });
        var okB = el('button', 'pj-move-btn primary', '移动到这里');
        okB.addEventListener('click', function () {
            var G = window.__groups;
            var reg = L.loadRegistry();
            var chk = G.validateMove(reg, selNodes(), moveTarget);
            if (!chk.ok) { movePathEl.textContent = '⚠ ' + chk.reason; return; }
            G.moveNodes(reg, selNodes(), moveTarget);
            L.saveRegistry(reg);
            moveDlg.classList.remove('open');
            setMulti(false);
            toast('已移动到「' + G.pathText(reg, moveTarget) + '」');
            refreshList();
        });
        row.appendChild(cancelB); row.appendChild(okB);
        box.appendChild(el('div', 'pj-move-title', '选择目标分组'));
        box.appendChild(movePathEl);
        box.appendChild(moveListEl);
        box.appendChild(row);
        moveDlg.appendChild(box);
        page.appendChild(moveDlg);
    }

    function renderMoveList() {
        var G = window.__groups;
        var reg = L.loadRegistry();
        moveListEl.innerHTML = '';
        movePathEl.textContent = '目标：' + G.pathText(reg, moveTarget);
        if (moveTarget) {
            var up = el('div', 'pj-move-item', '⬆ 上一级');
            up.addEventListener('click', function () {
                var g = G.findGroup(reg, moveTarget);
                moveTarget = (g && g.parent) || '';
                renderMoveList();
            });
            moveListEl.appendChild(up);
        }
        G.groupsIn(reg, moveTarget).forEach(function (g) {
            var it = el('div', 'pj-move-item', '📁 ' + g.name);
            it.addEventListener('click', function () { moveTarget = g.id; renderMoveList(); });
            moveListEl.appendChild(it);
        });
        if (!G.groupsIn(reg, moveTarget).length) {
            moveListEl.appendChild(el('div', 'pj-move-empty', '（此层没有子分组，点「移动到这里」完成）'));
        }
    }

    function openMoveDialog() {
        ensureMoveDlg();
        moveTarget = curGroup;
        renderMoveList();
        moveDlg.classList.add('open');
    }

    /* ---------- v52b：删除分组三选弹窗 ----------
     * 仅解除分组：子工程/子分组全部上移到被删分组的父路径
     * 完整删除：子工程数据 + 子分组一并删除
     * 取消 */
    var gdelDlg = null, gdelTarget = '', gdelNameEl = null;

    function ensureGroupDelDlg() {
        if (gdelDlg) return;
        gdelDlg = el('div', 'pj-move-dlg');
        var box = el('div', 'pj-move-box');
        gdelNameEl = el('div', 'pj-move-title', '');
        var info = el('div', 'pj-move-path', '');
        info.id = 'pj-gdel-info';
        var row = el('div', 'pj-move-btns');
        var bCancel = el('button', 'pj-move-btn', '取消');
        bCancel.addEventListener('click', function () { gdelDlg.classList.remove('open'); });
        var bLoose = el('button', 'pj-move-btn', '仅解除分组');
        bLoose.addEventListener('click', function () { doGroupDelete(false); });
        var bFull = el('button', 'pj-move-btn primary', '完整删除');
        bFull.style.background = '#b3261e';
        bFull.addEventListener('click', function () { doGroupDelete(true); });
        row.appendChild(bCancel); row.appendChild(bLoose); row.appendChild(bFull);
        box.appendChild(gdelNameEl);
        box.appendChild(info);
        box.appendChild(row);
        gdelDlg.appendChild(box);
        page.appendChild(gdelDlg);
    }

    function openGroupDeleteDialog(groupId) {
        var G = window.__groups;
        var reg = L.loadRegistry();
        var g = G.findGroup(reg, groupId);
        if (!g) return;
        ensureGroupDelDlg();
        gdelTarget = groupId;
        var names = G.collectProjectNames(reg, groupId);
        var childG = G.groupsIn(reg, groupId).length;
        var childP = G.projectsIn(reg, groupId).length;
        gdelNameEl.textContent = '删除分组「' + g.name + '」';
        document.getElementById('pj-gdel-info').textContent =
            '包含 ' + childP + ' 个工程、' + childG + ' 个子分组' +
            (names.length ? ('（涉及工程：' + names.join('、') + '）') : '');
        gdelDlg.classList.add('open');
    }

    function doGroupDelete(full) {
        var G = window.__groups;
        var reg = L.loadRegistry();
        var g = G.findGroup(reg, gdelTarget);
        var name = g ? g.name : '';
        if (full) {
            var names = G.collectProjectNames(reg, gdelTarget);
            if (names.length && !confirm('完整删除将连同 ' + names.length + ' 个工程及其数据一并删除，确定？')) return;
            var res = G.deleteGroupDeep(reg, gdelTarget);
            if (!res.ok) { toast(res.reason); return; }
            /* 逐个删工程数据目录 */
            var chain = Promise.resolve();
            names.forEach(function (n) {
                chain = chain.then(function () {
                    var p = L.pathsFor(n);
                    return store().remove(p.dir).catch(function () { });
                });
            });
            chain.then(function () {
                L.saveRegistry(reg);
                if (curGroup && !G.findGroup(reg, curGroup)) curGroup = '';
                gdelDlg.classList.remove('open');
                refreshList();
                toast('已完整删除「' + name + '」（含 ' + names.length + ' 个工程）');
            });
        } else {
            var res2 = G.dissolveGroup(reg, gdelTarget);
            if (!res2.ok) { toast(res2.reason); return; }
            L.saveRegistry(reg);
            if (curGroup === gdelTarget) curGroup = (g && g.parent) || '';
            gdelDlg.classList.remove('open');
            refreshList();
            toast('已解除「' + name + '」分组（子节点上移）');
        }
    }

    function longPress(elx, fn) {
        var timer = null, moved = false, sx = 0, sy = 0;
        elx.addEventListener('touchstart', function (e) {
            var t = e.touches[0];
            sx = t.clientX; sy = t.clientY; moved = false;
            timer = setTimeout(function () { if (!moved) { timer = null; fn(); } }, 500);
        }, { passive: true });
        elx.addEventListener('touchmove', function (e) {
            var t = e.touches[0];
            if (Math.abs(t.clientX - sx) > 10 || Math.abs(t.clientY - sy) > 10) { moved = true; if (timer) { clearTimeout(timer); timer = null; } }
        }, { passive: true });
        var clear = function () { if (timer) { clearTimeout(timer); timer = null; } };
        elx.addEventListener('touchend', clear);
        elx.addEventListener('touchcancel', clear);
        /* 桌面：右键长按等价 */
        elx.addEventListener('contextmenu', function (e) { e.preventDefault(); fn(); });
    }

    /* ---------- A2: 底部条/取消按钮/路径条 ---------- */
    /* ===================== 列表 ===================== */

    function refreshList() {
        var reg = L.loadRegistry();
        var G = window.__groups;
        var groups = G ? G.groupsIn(reg, curGroup) : [];
        var items = G ? G.projectsIn(reg, curGroup) : (reg.projects || []);
        listEl.innerHTML = '';
        var total = items.length;
        emptyEl.style.display = total ? 'none' : 'flex';

        /* 路径条 */
        if (crumbEl) {
            crumbEl.innerHTML = '';
            if (curGroup && G) {
                var up = el('button', 'pj-crumb-btn', '⬆ 上级');
                up.addEventListener('click', function () {
                    var g = G.findGroup(reg, curGroup);
                    curGroup = (g && g.parent) || '';
                    refreshList();
                });
                crumbEl.appendChild(up);
                crumbEl.appendChild(el('div', 'pj-crumb-path', G.pathText(reg, curGroup)));
            }
            crumbEl.style.display = (curGroup && G) ? 'flex' : 'none';
        }

        /* 分组卡片 */
        groups.forEach(function (g) {
            var key = 'g:' + g.id;
            var card = el('div', 'pj-card pj-gcard' + (multiMode ? ' selectable' : '') + (multiMode && selSet[key] ? ' sel' : ''));
            var check = el('div', 'pj-check', multiMode && selSet[key] ? '✓' : '');
            card.appendChild(check);
            var icon = el('div', 'pj-thumb-empty', '📁');
            card.appendChild(icon);
            var info = el('div', 'pj-info');
            info.appendChild(el('div', 'pj-name', g.name));
            var cnt = G.projectsIn(reg, g.id).length + G.groupsIn(reg, g.id).length;
            info.appendChild(el('div', 'pj-sub', cnt ? cnt + ' 个内容' : '空分组'));
            card.appendChild(info);
            var gdel = el('button', 'pj-del', '🗑');
            gdel.addEventListener('click', function (e) {
                e.stopPropagation();
                openGroupDeleteDialog(g.id);
            });
            card.appendChild(gdel);
            card.addEventListener('click', function () {
                if (multiMode) { toggleSel(key); return; }
                curGroup = g.id;
                refreshList();
            });
            longPress(card, function () { if (!multiMode) setMulti(true); toggleSel(key); });
            listEl.appendChild(card);
        });

        /* 工程卡片（沿用原渲染，加多选态） */
        items.forEach(function (item) {
            var key = 'p:' + item.name;
            var card = el('div', 'pj-card' + (multiMode ? ' selectable' : '') + (multiMode && selSet[key] ? ' sel' : ''));
            /* v66：卡片记住工程名与模式，顶栏徒标/置灰不用再查注册表 */
            card.setAttribute('data-name', item.name);
            card.setAttribute('data-mode', item.mode || 'model');

            var check = el('div', 'pj-check', multiMode && selSet[key] ? '✓' : '');
            card.appendChild(check);
            var thumb = el('div', 'pj-thumb-empty', '🔮');
            card.appendChild(thumb);

            if (item.hasModel) {
                var p = L.pathsFor(item.name);
                store().read(p.thumb).then(function (u8) {
                    if (u8 && u8.length) {
                        var blob = new Blob([u8], { type: 'image/png' });
                        thumb.textContent = '';
                        thumb.style.background = 'url(' + URL.createObjectURL(blob) + ') center/cover no-repeat';
                    }
                }).catch(function () { /* 没缩略图就留占位 */ });
            }

            var info = el('div', 'pj-info');
            info.appendChild(el('div', 'pj-name', item.name));
            var modeTxt = item.mode === 'video' ? '🎬 视频' :
                item.mode === 'audio' ? '🎵 音频' :
                item.mode === 'image' ? '🖼 图片' :
                (item.hasModel ? '已有模型' : '空工程');
            info.appendChild(el('div', 'pj-sub', modeTxt + ' · ' + String(item.updatedAt || '').slice(0, 16).replace('T', ' ')));
            card.appendChild(info);

            if (!multiMode) {
                var del = el('button', 'pj-del', '🗑');
                del.addEventListener('click', function (e) {
                    e.stopPropagation();
                    if (!confirm('删除工程「' + item.name + '」？模型数据会一并删除。')) return;
                    var p = L.pathsFor(item.name);
                    store().remove(p.dir).then(function () {
                        var reg2 = L.loadRegistry();
                        reg2.projects = reg2.projects.filter(function (x) { return x.name !== item.name; });
                        L.saveRegistry(reg2);
                        refreshList();
                        toast('已删除「' + item.name + '」');
                    }).catch(function (e2) { toast('删除失败：' + (e2 && e2.message || e2)); });
                });
                card.appendChild(del);
            }

            card.addEventListener('click', function () {
                if (multiMode) { toggleSel(key); return; }
                openProject(item.name);
            });
            longPress(card, function () { if (!multiMode) setMulti(true); toggleSel(key); });
            listEl.appendChild(card);
        });
        if (!total && !groups.length) emptyEl.style.display = 'flex';
        syncGateBadge();
    }

    /* ===================== 场景 ===================== */

    function clearScene() {
        var scene = window.scene;
        if (!scene || !scene.events) return;
        try { scene.events.fire('scene.clear'); } catch (e) { /* 忽略 */ }
    }

    async function importModelBytes(bytes, filename) {
        var scene = window.scene;
        if (!scene || !scene.events) throw new Error('编辑器未就绪');
        var file = new File([bytes], filename);
        var res = await scene.events.invoke('import', [{ filename: filename, contents: file }]);
        return res;
    }

    /* v66：首页顶栏“三维不可用”徒标 —— 只提示，不挡任何图片/视频/音频操作 */
    function syncGateBadge() {
        if (!gateBadge) return;
        if (no3d()) {
            gateBadge.innerHTML = '';
            var ico = el('span', '', '⚠');
            ico.style.fontSize = '0.95rem';
            gateBadge.appendChild(ico);
            gateBadge.appendChild(el('span', '', no3dReason() + '（可打开 3D 工程做只读查看；图片 / 视频 / 音频照常可用）'));
            gateBadge.style.display = 'flex';
        } else {
            gateBadge.style.display = 'none';
        }
        /* 3D 工程卡片置灰（v67：仍可点，点开转只读查看器） */
        var cards = listEl ? listEl.querySelectorAll('.pj-card') : [];
        var off = no3d();
        for (var i = 0; i < cards.length; i++) {
            var md = cards[i].getAttribute('data-mode');
            if (md && md !== 'model') {
                cards[i].classList.remove('pj-card-off');
            } else if (off) {
                cards[i].classList.add('pj-card-off');
                cards[i].setAttribute('title', '本机无 WebGPU：进场景工作台（可查看、摆放人偶/道具并存盘）');
            } else {
                cards[i].removeAttribute('title');
                cards[i].classList.remove('pj-card-off');
            }
        }
    }

    /* ===================== 新建 / 打开 ===================== */

    async function createProject(name, mode) {
        if (busy) return;
        var m = mode || 'model';
        busy = true;
        try {
            var p = L.pathsFor(name);
            if (m === 'model') {
                currentProject = name;
                /* v162：新建 3D 工程立刻同步 dock 用的工程名键（否则描述面板键落到 default） */
                window.__sceneProjectName = name;
                lastSavedSnapshot = null;
                clearScene();
                showWait('创建工程…');

                // v30 #1：新工程从干净默认视口开始——相机/基准点/游标/手动裁剪
                // 全部重置，不再继承上一个工程调整过的视角
                try {
                    var d0 = window.__director;
                    if (d0 && d0.resetViewport) d0.resetViewport();
                } catch (e) { /* 引擎未就绪就算了 */ }

                // 关键：新建就得把空工程落盘。v29 起写的是纯状态 project.json
                // （几 KB），不再打 zip；模型字节由保存时按内容寻址另存。
                await store().write(p.state, new TextEncoder().encode(JSON.stringify(L.emptyProjectState())));
            } else if (m === 'image') {
                // v49 图片工程：图片字节由工作台导入时按内容寻址落 files/，
                // 笔画在 localStorage（img-store）。这里只建 meta 空记录，
                // 与 AV 同一模式：新建不落图，重开不丢设置。
                showWait('创建工程…');
                if (window.__imgLogic) {
                    window.__imgLogic.saveMeta(window.__imgLogic.emptyMeta(name));
                }
            } else {
                // v45 AV 工程（R4）：媒体不进包（300MB 级，方案 §3.2），
                // 只落 meta.json 带模式标记；AV 工作台的 meta/folderUri/fps
                // 写入 localStorage（av-store），这里先建空记录，否则重开时丢设置
                showWait('创建工程…');
                if (window.__avLogic) {
                    var am = window.__avLogic.emptyMeta(name, m);
                    window.__avLogic.saveMeta(am);
                }
            }

            var meta = {
                name: name,
                mode: m,
                updatedAt: new Date().toISOString(),
                hasModel: false
            };
            await store().write(p.meta, new TextEncoder().encode(JSON.stringify(meta)));
            /* v52b：在子分组里新建的工程落在当前浏览的分组 */
            meta.group = curGroup || '';
            L.saveRegistry(L.upsertProject(L.loadRegistry(), meta));

            hideWait();
            if (m === 'model') {
                if (no3d()) {
                    /* v68：无 WebGPU 时进场景工作台（WebGL2），可以摆人偶/道具并存盘。
                     * 不加载编辑器引擎，避免又一次启动崩溃。 */
                    hideWait();
                    busy = false;
                    toast('已创建「' + name + '」，进入场景工作台');
                    openSceneWorkbench(name);
                    return;
                }
                showEditorPage();
                // 空工程落盘后就是“已保存”状态，返回时不该弹未保存确认
                lastSavedSnapshot = snapshotNow();
                toast('已创建「' + name + '」，请导入模型');
            } else if (m === 'video' || m === 'audio') {
                // AV 工作台直接接管（工程页垫底，工作台返回时恢复）
                showProjectsPage();
                if (window.__av) window.__av.open(name);
                else toast('AV 工作台模块未加载');
            } else {
                // v49 图片工作台
                showProjectsPage();
                if (window.__img) window.__img.open(name);
                else toast('图片工作台模块未加载');
            }
        } catch (err) {
            console.error('[projects] create failed', err);
            toast('创建失败：' + (err && err.message ? err.message : '未知错误'));
        } finally {
            hideWait();
            busy = false;
        }
    }

    /* 区分“文件不存在”和“文件坏了”。
     * 只有前者可以当空工程恢复；后者是真数据损坏，覆盖掉就把用户的活弄没了。 */
    function isMissingFileError(err) {
        var msg = String((err && (err.message || err.error)) || err || '').toLowerCase();
        var code = String((err && err.code) || '').toUpperCase();
        if (code === 'NOT_FOUND' || code === 'ENOENT') return true;
        return msg.indexOf('不存在') >= 0 ||
            msg.indexOf('does not exist') >= 0 ||
            msg.indexOf('no such file') >= 0 ||
            msg.indexOf('not found') >= 0;
    }

    /* v45h：真机 08:57 截图——「打开工程：读取数据…」转圈永久卡死（存储挂起→busy 死锁）。
     * 看门狗 + 存储超时护栏，任何挂起 6s 内强制解锁并提示。 */
    function pjDlog(msg) {
        try {
            var cap = window.Capacitor;
            var p = cap && cap.Plugins && cap.Plugins.DebugLog;
            if (p && p.append) { var r = p.append({ text: '[pj] ' + msg }); if (r && r.catch) r.catch(function () { }); }
        } catch (e) { }
    }
    var waitTimer = null;
    function armWaitWatchdog(label) {
        if (waitTimer) clearTimeout(waitTimer);
        waitTimer = setTimeout(function () {
            waitTimer = null;
            var stuck = waitEl && waitEl.classList.contains('show');
            if (stuck) {
                hideWait();
                busy = false;
                pjDlog('WATCHDOG ' + label + ' 等待框超 6s，强制解锁');
                toast('操作超时已取消，请重试');
            }
        }, 6000);
    }
    function storeTimeout(pr, ms, label) {
        var t = new Promise(function (_, rej) {
            setTimeout(function () { rej(new Error(label + ' 超时')); }, ms);
        });
        return Promise.race([Promise.resolve(pr), t]);
    }

    /* 工程是不是 3D 工程：优先读 registry.mode，读不到当作 3D（旧工程都是 3D） */
    function projectModeOf(name) {
        var reg = L.loadRegistry();
        var hit = (reg.projects || []).filter(function (p) { return p.name === name; })[0];
        return (hit && hit.mode) || 'model';
    }

    /* v68：页面跳转统一走这里。
     * 好处：探针可以把 window.__NAV_HOOK 挂上去拦下跳转，从而在不真正离开
     * 首页的前提下断言「路由到了哪个页面」——之前直接写 location.href，
     * 一导航后面的断言全丢。 */
    function go(url) {
        if (typeof window.__NAV_HOOK === 'function') { window.__NAV_HOOK(url); return; }
        location.href = url;
    }

    /* v67：3D 工程在无 WebGPU 设备上不再直接拦死，改为跳工作台（方案 B）。
     * 工作台用 PlayCanvas legacy gsplat 组件跑 WebGL2，能看泼溅+GLB 摆位；
     * v68 起还能摆放人偶/道具并存回工程（纯实体变换，不需要 WebGPU）。 */
    function openReadonlyViewer(name) {
        var url = './viewer.html?project=' + encodeURIComponent(name);
        pjDlog('route READONLY viewer ' + name);
        go(url);
    }

    /* v68：场景工作台 = 可摆放版本（能放人偶/道具并存回工程）。
     * 和只读查看器的区别只有 edit 权限，页面是同一个。 */
    function openSceneWorkbench(name) {
        var url = './viewer.html?project=' + encodeURIComponent(name);
        pjDlog('route WORKBENCH ' + name);
        go(url);
    }

    async function openProject(name) {
        if (busy) return;
        if (no3d() && projectModeOf(name) === 'model') {
            openSceneWorkbench(name);
            return;
        }
        busy = true;
        try {
            pjDlog('openProject(' + name + ') start');
            armWaitWatchdog('openProject');
            showWait('打开工程：读取数据…');
            var p = L.pathsFor(name);
            // v45 模式路由：AV 工程走 AV 工作台（媒体不进包，无 project.json）
            try {
                var mb = await storeTimeout(store().read(p.meta), 4000, '读取工程数据');
                pjDlog('meta read ok ' + (mb && mb.byteLength || 0) + 'B');
                var mm = JSON.parse(new TextDecoder().decode(mb));
                if (mm && mm.mode === 'image') {
                    // v49：图片工程路由（图片不进包，meta.json 带模式标记）
                    if (window.__img) {
                        pjDlog('route IMG ' + name);
                        hideWait();
                        busy = false;
                        window.__img.open(name);
                        return;
                    }
                    toast('图片工作台模块未加载');
                    return;
                }
                if (mm && (mm.mode === 'video' || mm.mode === 'audio')) {
                    if (window.__av) {
                        pjDlog('route AV ' + name + ' mode=' + mm.mode);
                        hideWait();     // v45r：AV 路由立刻收起等待框并复位 busy（此前靠 6s 看门狗，工作台上假弹「操作超时」）
                        busy = false;
                        window.__av.open(name);
                        return;
                    }
                    toast('AV 工作台模块未加载');
                    return;
                }
            } catch (e) {
                pjDlog('meta read miss/err: ' + (e && e.message || e));
                /* 无 meta/读取失败/超时：按 3D 工程走 */
            }
            var state, files = {}, recovered = false, migrated = false;

            try {
                // v29：先读纯状态（几 KB）。读不到再着 legacy zip 迁移。
                var stateBytes = await storeTimeout(store().read(p.state), 6000, '读取工程状态');
                state = JSON.parse(new TextDecoder().decode(stateBytes));
            } catch (v29Err) {
                var legacy = await store().stat(p.proj);
                if (legacy && legacy.size) {
                    // v28- 的自包含 zip：流式迁移成内容寻址布局（边解压边落盘，
                    // 不整包进内存），迁移完旧 zip 已删、state 已写，直接用。
                    setWait('打开工程：升级旧格式存储…');
                    state = await L.migrateLegacyProject(p);
                    migrated = true;
                } else if (isMissingFileError(v29Err)) {
                    // v28 及以前新建工程只往注册表写了一条记录，没有落盘，
                    // “新建→返回→点开”必然读不到。这类空壳按空工程恢复并补写。
                    state = L.emptyProjectState();
                    recovered = true;
                } else {
                    throw v29Err;
                }
            }

            clearScene();
            setWait('打开工程：载入模型…');

            // v29：模型/道具字节按引用从 files/<hash> 逐个读。
            // 同一个 GLB 放两个道具也只有一个文件，两实例共享同一份字节——
            // #2 的双份内存占用在这里一并解决。
            var need = [];
            if (state.model && state.model.path) need.push(state.model.path);
            (state.props || []).forEach(function (r) {
                if (r.file && need.indexOf(r.file) < 0) need.push(r.file);
            });
            for (var i = 0; i < need.length; i++) {
                files[need[i]] = await store().readViaUri(p.dir + '/' + need[i]);
            }

            // 先重建模型：导演台的对象都摆在模型上，且相机包围盒依赖它
            if (state.model && state.model.path && files[state.model.path]) {
                await importModelBytes(files[state.model.path], state.model.name || 'model.ply');
            }

            var d = window.__director;
            /* v101 MYT-0007：回填场景卡组引用（TC-602 持久化） */
            try {
              var __cgKey = 'moyutai-scene-cg-' + name;
              if (state && state.sceneCharGroupRef) localStorage.setItem(__cgKey, state.sceneCharGroupRef);
              else localStorage.removeItem(__cgKey);
            } catch (eCg2) { /* 忽略 */ }
            if (d && d.restoreProject) {
                setWait('打开工程：还原场景…');
                var r = await d.restoreProject(state, files);
                if (r && r.ok === false) {
                    toast('部分对象未能还原：' + (r.failed || []).join('、'));
                }
            } else {
                toast('导演台模块未就绪，仅还原模型');
            }

            if (recovered) {
                await store().write(p.state, new TextEncoder().encode(JSON.stringify(state)));
            }

            currentProject = name;
            window.__sceneProjectName = name; /* v147：dock 与导出链读同一个工程 key */
            lastSavedSnapshot = snapshotNow();
            hideWait();
            showEditorPage();
            /* v147：场景图改名引用批量同步；更新后刷新机位条文案。 */
            if (window.SceneRenameSync) {
                window.SceneRenameSync.scene3d(name).then(function (changed) {
                    if (changed) {
                        document.dispatchEvent(new Event('scene-rename-synced'));
                        toast('已同步场景图改名引用');
                    }
                }).catch(function (e) { pjDlog('scene rename sync ERR ' + (e && e.message || e)); toast('场景引用同步失败，请重开工程'); });
            }
            toast(recovered ?
                '已按空工程打开「' + name + '」（工程文件原先缺失，已补写）' :
                (migrated ? '已打开「' + name + '」（存储已升级，体积去重）' :
                 '已打开「' + name + '」'));
        } catch (err) {
            console.error('[projects] open failed', err);
            toast('打开失败：' + (err && err.message ? err.message : '未知错误'));
        } finally {
            hideWait();
            busy = false;
        }
    }

    /* ===================== 快照 ===================== */

    function snapshotNow() {
        var d = window.__director;
        if (!d || !d.projectSnapshot) return null;
        try { return d.projectSnapshot(); } catch (e) { return null; }
    }

    function extOf(name) {
        var m = String(name || '').match(/\.([^.]+)$/);
        return m ? m[1].toLowerCase() : 'ply';
    }

    /* ===================== 保存 ===================== */

    async function saveProject() {
        if (!currentProject) { toast('不在工程中'); return false; }
        if (busy) return false;
        busy = true;
        var t0 = Date.now();
        try {
            showWait('保存工程…');
            var snap = snapshotNow();
            if (!snap) { toast('场景状态未就绪'); return false; }

            var d = window.__director;
            var p = L.pathsFor(currentProject);
            var totalBytes = 0;

            // 模型：内容寻址落盘（SHA-1 命名，已存在就跳过——跨保存去重），
            // state 只存引用。打开时按需读，不再整包 zip 过 base64。
            var model = d && d.projectModel ? d.projectModel() : null;
            if (model && model.bytes && model.bytes.length) {
                snap.model = {
                    name: model.name,
                    path: await L.putContentFile(p, extOf(model.name), model.bytes)
                };
                totalBytes += model.bytes.length;
            } else {
                snap.model = null;
            }

            // 道具：同一个模型放 N 个也只存一份——#2 的 173MB 就是两份 86MB。
            var propFiles = d && d.projectPropFiles ? d.projectPropFiles() : [];
            for (var i = 0; i < propFiles.length; i++) {
                setWait('保存工程：写入模型 ' + (i + 1) + '/' + propFiles.length + '…');
                var f = propFiles[i];
                var ref = await L.putContentFile(p, extOf(f.path), f.bytes);
                (snap.props || []).forEach(function (r) {
                    if (r.file === f.path) r.file = ref;
                });
                totalBytes += f.bytes.length;
            }

            /* v101 MYT-0007：3D 工程绑定的全局卡组引用并入 state（restore 不感知，仅导出/续用） */
            try {
              var __cgKey = 'moyutai-scene-cg-' + currentProject;
              var __cgRef = localStorage.getItem(__cgKey);
              if (__cgRef) snap.sceneCharGroupRef = __cgRef;
            } catch (eCg) { /* 无卡组引用照常保存 */ }
            var stBytes = new TextEncoder().encode(JSON.stringify(snap));
            await store().write(p.state, stBytes);

            // 缩略图
            var thumb = await captureThumb();
            if (thumb) await store().write(p.thumb, thumb);

            // hasModel 口径修正：GLB 道具也算有模型（v28 只认 splat，
            // 纯 GLB 工程一直错标“空工程”）
            var meta = {
                name: currentProject,
                updatedAt: new Date().toISOString(),
                hasModel: !!(snap.model || (snap.props && snap.props.length))
            };
            await store().write(p.meta, new TextEncoder().encode(JSON.stringify(meta)));
            L.saveRegistry(L.upsertProject(L.loadRegistry(), meta));

            lastSavedSnapshot = snap;
            hideWait();
            toast('已保存「' + currentProject + '」 状态' + fmtBytes(stBytes.length) +
                (totalBytes ? ' · 模型' + fmtBytes(totalBytes) : '') +
                ' · ' + ((Date.now() - t0) / 1000).toFixed(1) + 's');
            return true;
        } catch (err) {
            console.error('[projects] save failed', err);
            toast('保存失败：' + (err && err.message ? err.message : '未知错误'));
            return false;
        } finally {
            hideWait();
            busy = false;
        }
    }

    function fmtBytes(n) {
        if (n > 1024 * 1024) return (n / 1024 / 1024).toFixed(1) + 'MB';
        if (n > 1024) return (n / 1024).toFixed(0) + 'KB';
        return n + 'B';
    }

    /* ===================== v101 MYT-0007：3D 场景 marks 导出 ===================== */
    /* 按 shot 导出一组角色遮罩：复用导演台离屏渲染（render.offscreen）。
     * 命名（QA TC-615 定稿）：marks-scene-<工程>.json（无绑定）/ marks-scene-<工程>-<时间戳>.zip（含遮罩）
     * zip 结构对齐视频打标：marks.json + masks/<shotId>/0/<人偶名>.png（帧号恒 0）
     * 极性（TC-610）：黑底不透明 + 人偶形状 alpha=0（与视频 v56b、替换脚本 ImageOps.invert(alpha) 消费一致）。
     * chars 条目：name（人偶名，含 _N 去重后缀）/ mask（相对路径）/ cardId / global_desc / prompt_extend
     */
    /* v110：dataURL → Uint8Array（角色图打包用） */
    function dataUrlToU8(u) {
        var m = /^data:image\/[a-z0-9+.-]+;base64,/i.exec(u || '');
        if (!m) return null;
        var b64 = u.slice(m[0].length), bin = atob(b64), arr = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
        return arr;
    }
    /* v110：dataURL → 扩展名 */
    function dataUrlExt2(u) {
        var m = /^data:image\/([a-z0-9+.-]+)[;,]/i.exec(u || '');
        if (!m) return 'jpg';
        return m[1] === 'jpeg' ? 'jpg' : m[1];
    }

    function sceneExportName(hasMask) {
        var ts = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
        return 'marks-scene-' + String(currentProject).replace(/[\\/:*?"<>|]/g, '_') +
            (hasMask ? '-' + ts + '.zip' : '.json');
    }

    function sceneSafeName(n) {
        return String(n || '').replace(/[\\/:*?"<>|\s]+/g, '_');
    }

    /* 同 shot 内按 name 去重：重名 → _1/_2 下标（老板定稿：不用不知名后缀）。
     * 遍历顺序 = 导演台 puppets 数组序（与摆放序一致），首个保留原名。 */
    function sceneDedupeNames(puppets) {
        var count = {};
        var out = [];
        puppets.forEach(function (p) {
            var m = sceneSafeName(p.name).match(/^(.*)_(\d+)$/);
            var core = m ? m[1] : sceneSafeName(p.name);
            if (count[core] === undefined) { count[core] = 0; out.push({ id: p.id, name: core }); }
            else { count[core] += 1; out.push({ id: p.id, name: core + '_' + count[core] }); }
        });
        return out;
    }

    /* 遮罩 PNG：RGBA byte 数组 → 黑底不透明 + 形状 alpha=0 canvas PNG。
     * a>127 视为人偶像素（抗锯齿边归形状侧，符合 QA 意见 3 的 2px 羽化带不判失败）。 */
    function maskPngFromRgba(rgba, w, h) {
        return new Promise(function (res) {
            var cv = document.createElement('canvas');
            cv.width = w; cv.height = h;
            var ctx = cv.getContext('2d');
            var img = ctx.createImageData(w, h);
            for (var i = 0; i < rgba.length; i += 4) {
                var on = rgba[i + 3] > 127;
                img.data[i] = 0;
                img.data[i + 1] = 0;
                img.data[i + 2] = 0;
                img.data[i + 3] = on ? 0 : 255;
            }
            ctx.putImageData(img, 0, 0);
            cv.toBlob(function (b) {
                if (!b) { res(null); return; }
                b.arrayBuffer().then(function (ab) { res(new Uint8Array(ab)); });
            }, 'image/png');
        });
    }

    /* v104：renderShot 返回预览 dataUrl → 载入 → 逐像素极性翻转（黑底 alpha=255 + 形状 alpha=0，TC-610 口径） */
    function maskPngFromDataUrl(dataUrl) {
        return new Promise(function (res) {
            var im = new Image();
            im.onload = function () {
                var w = im.naturalWidth, h = im.naturalHeight;
                var cv = document.createElement('canvas');
                cv.width = w; cv.height = h;
                var ctx = cv.getContext('2d');
                ctx.drawImage(im, 0, 0);
                var d = ctx.getImageData(0, 0, w, h);
                for (var i = 0; i < d.data.length; i += 4) {
                    var on = d.data[i + 3] > 127;
                    d.data[i] = 0; d.data[i + 1] = 0; d.data[i + 2] = 0;
                    d.data[i + 3] = on ? 0 : 255;
                }
                ctx.putImageData(d, 0, 0);
                cv.toBlob(function (b) {
                    if (!b) { res(null); return; }
                    b.arrayBuffer().then(function (ab) { res(new Uint8Array(ab)); });
                }, 'image/png');
            };
            im.onerror = function () { res(null); };
            im.src = dataUrl;
        });
    }

    async function sceneExportMarks() {
        var SLOG = function (m) { console.log('[scene-export] ' + m); try { showWait('导出 Marks：' + m); } catch (eW) { } };
        SLOG('检查导演台…');
        var d = window.__director;
        if (!d || !d.projectSnapshot) { toast('导演台未就绪'); return { ok: false }; }
        SLOG('取场景快照…');
        var snap = snapshotNow();
        if (!snap) { toast('场景状态未就绪'); return { ok: false }; }
        /* v156 需求2：无卡人偶也参与遮罩导出（不绑卡只是无角色图/描述，遮罩照出） */
        var puppets = (d.puppets || []).slice();
        SLOG('绑定人偶 ' + puppets.length + ' 只（含未绑卡）' + '，镜头 ' + ((d.shots || []).length) + ' 个');
        /* v104：无机位 → 用当前相机视角做临时机位（老板裁定：机位号 = 已有数+1，导出后移除） */
        var freeShotId = null;
        var exportShots = (d.shots || []).slice();
        if (!exportShots.length) {
            if (d.capturePose && d.addShot && d.removeShot) {
                var added = d.addShot('');   /* addShot 用 capturePose 建机位，名字默认 机位N */
                if (added === 'in-view') { SLOG('引擎处于机位查看模式，无法取自由视角'); return { ok: false }; }
                freeShotId = d.nextShotId - 1;
                exportShots = [{ id: freeShotId, name: '机位' + freeShotId + '（自由视角）', aspect: '16:9' }];
                SLOG('未建机位：临时机位' + freeShotId + ' = 当前视角（导出后移除）');
            } else {
                SLOG('无机位且引擎不支持取视角，仅导出 JSON');
            }
        }
        var hasMask = puppets.length > 0;
        var named = hasMask ? sceneDedupeNames(puppets) : [];
        var byId = {};
        named.forEach(function (n) { byId[n.id] = n.name; });

        /* 卡组数据（global_desc / prompt_extend）——与音频链路同源（CCG 全局卡组库） */
        /* v111：卡组 key 与 dock.js cgKey 对齐（window.__sceneProjectName || 'default'）——
         * 旧代码用 currentProject，与 dock 不同步时 cardById 为空 → global_desc/角色图全丢（老板 18:31 包实锤） */
        var cgRef = null;
        try { cgRef = localStorage.getItem('moyutai-scene-cg-' + (window.__sceneProjectName || 'default')); } catch (eCg) { }
        var cards = [];
        if (cgRef && window.CCG) {
            var gd = window.CCG.get(cgRef);
            cards = (gd && gd.cards) || [];
        }
        if (!cards.length && window.__sceneCards && window.__sceneCards.cards) {
            try { cards = window.__sceneCards.cards() || []; } catch (eC2) { }
        }
        var cardById = {};
        cards.forEach(function (c) { cardById[c.id] = c; });
        /* v115：imgFull 回填 —— 卡组库保存时把原图剥进了 IndexedDB（CGFull），slim 里只有头像，
         * 不回填的话场景导出永远 full=NONE（老板 21:24 卡组包实锤：卡组里原图都在）。 */
        if (cgRef && window.CGFull && window.CGFull.all) {
            try {
                var fulls = await window.CGFull.all(cgRef);
                var filled = 0;
                Object.keys(fulls).forEach(function (cid) {
                    var cd = cardById[cid];
                    if (cd && fulls[cid]) { if (!cd.imgFull) cd.imgFull = fulls[cid]; filled++; }
                });
                SLOG('[charimg] imgFull 回填 ' + filled + ' 张（来自 IndexedDB 原图层）');
            } catch (eFull) { SLOG('[charimg] imgFull 回填失败: ' + (eFull && eFull.message || eFull)); }
        }

        var marks = { version: 1, mode: 'scene', project: currentProject, exportedAt: new Date().toISOString() };
        /* v134 MYT-0012 R1：3D 两层场景导出（机位级 marks[].scene 未设不写；
         * 工程级默认 → 顶层 scene_group + scene，存在才写）。
         * 绑定存 localStorage 'moyutai-scene-sg-<工程>'（组id）+ '-def'（默认图名）。 */
        try {
            var _sgId = localStorage.getItem('moyutai-scene-sg-' + currentProject);
            if (_sgId && window.ASSETS) {
                var _sgName = window.ASSETS.nameOf(_sgId);
                if (_sgName) {
                    marks.scene_group = _sgName;
                    var _defImg = localStorage.getItem('moyutai-scene-sg-' + currentProject + '-def');
                    if (_defImg) marks.scene = _defImg;
                }
            }
        } catch (eSg) { /* 绑定读取失败不阻塞导出 */ }
        var marksArr = [], chars = [];
        var pngByPath = {};
        var charFiles = {}; /* v112：角色图 bytes，cEntry 段直接填充 */

        /* 逐 shot 渲染：每个 shot 一组遮罩（老板裁定 1） */
        for (var si = 0; si < exportShots.length; si++) {
            var shot = exportShots[si];
            /* v156 需求7：目录名按机位名输出（safe 化 + 重名整序号兜底）；marks 节点带 name，旧 PC 按 seg 兼容 */
            var shotDir = sceneSafeName(shot.name || ('机位' + shot.id)) || ('机位' + shot.id);
            if (exportShots.filter(function (s2) { return s2 !== shot && (sceneSafeName(s2.name || ('机位' + s2.id)) === shotDir); }).length) {
                shotDir = shotDir + '_' + shot.id;
            }
            /* v110：base 渲染图——该机位全景（不隐藏任何人偶/道具），给人物替换当底图 */
            try {
                SLOG('渲染 base shot=' + shot.id + '…');
                var rb = await d.renderShot(shot.id);
                if (rb && rb.ok && rb.dataUrl) {
                    var bp = 'base/' + shotDir + '/0/base.png';
                    var bRaw = dataUrlToU8(rb.dataUrl);
                    if (bRaw) pngByPath[bp] = bRaw;
                    SLOG('base 图完成 ' + bp + ' (' + rb.width + 'x' + rb.height + ')');
                } else {
                    console.error('[scene-export] base 渲染失败 shot=' + shot.id + ' reason=' + (rb && rb.reason));
                    SLOG('base 渲染失败 shot=' + shot.id + '（继续导出遮罩）');
                }
            } catch (eBase) { console.error('[scene-export] base 渲染异常 ' + eBase); }
            var shot = exportShots[si];
            var savedEnabled = d.puppets.map(function (p) { return p.entity.enabled; });
            try {
                for (var pi = 0; pi < puppets.length; pi++) {
                    var target = puppets[pi];
                    var targetName = byId[target.id];
                    if (!targetName) continue;
                    var isGone = [];
                    d.puppets.forEach(function (p) {
                        if (p !== target && p.entity.enabled) { p.entity.enabled = false; isGone.push(p); }
                    });
                    d.props.forEach(function (p) {
                        if (p.entity.enabled) { p.entity.enabled = false; isGone.push(p); }
                    });
                    target.entity.enabled = true;
                    d.scene.forceRender = true;
                    try {
                        /* v104：渲染走引擎 renderShot（gotoShot 相机定位 + 150ms 稳定 + 标记隐藏 + PNG 直出），与预览同链 */
                        SLOG('渲染 shot=' + shot.id + ' 人偶=' + targetName + '…');
                        var rs = await d.renderShot(shot.id);
                        if (!rs || !rs.ok || !rs.dataUrl) {
                            console.error('[scene-export] renderShot 失败 shot=' + shot.id + ' puppet=' + targetName + ' reason=' + (rs && rs.reason));
                            SLOG('渲染失败 shot=' + shot.id + ' 人偶=' + targetName);
                        } else {
                            /* 极性翻转（TC-610）：renderShot 出的是预览画面，遮罩要黑底+形状抠穿 */
                            SLOG('遮罩编码 shot=' + shot.id + ' 人偶=' + targetName + ' (' + rs.width + 'x' + rs.height + ')…');
                            var png = await maskPngFromDataUrl(rs.dataUrl);
                            if (!png) console.error('[scene-export] 极性编码失败 shot=' + shot.id + ' puppet=' + targetName);
                            var path = 'masks/' + shotDir + '/0/' + targetName + '.png';
                            pngByPath[path] = png;
                            var card = cardById[target.cardId] || {};
                            /* v156 修订（老板 21:44）：人偶类型标记（charId 的人类名，女人/男人/柴犬/西装猫/方块）；PC 端用来识别末绑卡人偶的模型类型 */
                            var charMeta = (d.listCharacters ? d.listCharacters() : []).filter(function (c) { return c.id === target.charId; })[0];
                            var cEntry = { name: targetName, mask: path, cardId: target.cardId || undefined, type: (charMeta && charMeta.name) || target.charId || '未知' };
                            /* v112：角色图直接在 card 变量在手处解码入包（zip 段二次取数链路不可靠，老板 19:27 包实锤） */
                            var ciLog = [targetName];
                            if (card.img) {
                                cEntry.charImg = 'chars/' + sceneSafeName(targetName) + '.jpg';
                                var uImg = dataUrlToU8(card.img);
                                if (uImg) { charFiles[cEntry.charImg] = uImg; ciLog.push('img=' + uImg.length + 'B'); } else ciLog.push('img=DECODE_FAIL');
                            } else ciLog.push('img=NONE');
                            if (card.imgFull) {
                                cEntry.charImgFull = 'chars_full/' + sceneSafeName(targetName) + '.' + dataUrlExt2(card.imgFull);
                                var uFull = dataUrlToU8(card.imgFull);
                                if (uFull) { charFiles[cEntry.charImgFull] = uFull; ciLog.push('full=' + uFull.length + 'B'); } else ciLog.push('full=DECODE_FAIL');
                            } else ciLog.push('full=NONE');
                            SLOG('[charimg] ' + ciLog.join(' '));
                            /* v116：描述 = dock 描述面板覆盖层 __sceneCardDesc 合并（卡字段 + 旧名兜底同口径） */
                            try {
                                var dd2 = (window.__sceneCardDesc && window.__sceneCardDesc(card)) || {};
                                if (dd2.global_desc) cEntry.global_desc = dd2.global_desc;
                                if (dd2.prompt_extend) cEntry.prompt_extend = dd2.prompt_extend;
                            } catch (eD) { }
                            if (!cEntry.global_desc && card.global_desc) cEntry.global_desc = card.global_desc;
                            if (!cEntry.prompt_extend && card.prompt_extend) cEntry.prompt_extend = card.prompt_extend;
                            if (!cEntry.global_desc && !cEntry.prompt_extend && card.orig_char_desc) cEntry.global_desc = card.orig_char_desc;
                            /* v156b：未绑卡人偶的描述存「人偶名」键（dock 面板自由输入），导出时合并 */
                            if (!cEntry.global_desc && !cEntry.prompt_extend) {
                                try {
                                    /* v162：未绑卡描述键加工程前缀，读 localStorage（重启不丢），sessionStorage 旧数据兜底 */
                                    var _fk = 'moyutai-scene-desc-free:' + (window.__sceneProjectName || 'default') + ':' + targetName;
                                    var _fo = JSON.parse(localStorage.getItem(_fk) || sessionStorage.getItem(_fk) || '{}');
                                    if (_fo.global_desc) cEntry.global_desc = _fo.global_desc;
                                    if (_fo.prompt_extend) cEntry.prompt_extend = _fo.prompt_extend;
                                    if (_fo.global_desc || _fo.prompt_extend) ciLog.push('free-desc=yes');
                                } catch (eFr) { }
                            }
                            chars.push(cEntry);
                            if (marksArr.filter(function (m) { return m.seg === shot.id; }).length === 0) {
                                /* v134 MYT-0012 F-10：机位级场景（3D 两层）——绑定存 moyutai-scene-shots-<工程>，未设不写 */
                                var _shotScene = null;
                                try {
                                    var _sm = JSON.parse(localStorage.getItem('moyutai-scene-shots-' + currentProject) || '{}') || {};
                                    _shotScene = _sm[String(shot.id)] || null;
                                } catch (eSm) { }
                                /* v162 老板 12:32：加 dir（实际目录名，与 base/masks 目录一致）——重名机位目录带 _<id>，PC 直接按 dir 找目录不靠猜 */
                                var _mObj = { seg: shot.id, type: 'scene', name: shot.name || ('机位' + shot.id), dir: shotDir };
                                if (_shotScene) _mObj.scene = _shotScene;
                                marksArr.push(_mObj);
                            }
                        }
                    } catch (eMask) {
                        console.error('[scene-export] mask render failed', eMask);
                    }
                    isGone.forEach(function (p) { p.entity.enabled = true; });
                }
            } finally {
                savedEnabled.forEach(function (en, idx2) { d.puppets[idx2].entity.enabled = en; });
                d.scene.forceRender = true;
            }
        }

        marks.marks = marksArr;
        marks.chars = chars;

        if (freeShotId != null && d.removeShot) { try { d.removeShot(freeShotId); SLOG('临时机位已移除'); } catch (eRm) { } }
        SLOG('打包 marks.json（chars=' + chars.length + '，遮罩=' + Object.keys(pngByPath).length + '）…');
        var text = JSON.stringify(marks);
        /* v139 ④：绑了场景组时无遮罩也出 zip，文件名跟着走 zip（内容与扩展名必须一致） */
        var _sgBound = false;
        try { _sgBound = !!(localStorage.getItem('moyutai-scene-sg-' + currentProject) && window.ASSETS && window.ASSETS.sceneExportPlan); } catch (eSb) { }
        var name = sceneExportName(hasMask || _sgBound);
        var bytes;
        /* v139 ④：绑定场景组时无遮罩也出 zip（老板 22:47：打标结果要带场景 JSON+图，
         * 与视频工程同构）。_sgBound 在上方 name 计算前已定。 */
        if (hasMask || _sgBound) {
            if (!window.fflate) { toast('fflate 未加载，无法打包遮罩', true); return { ok: false }; }
            var entries = { 'marks.json': window.fflate.strToU8(text) };
            /* v114：角色图 + 遮罩合并（原 v112 在此合并 charFiles 后又被第二个 var entries 覆盖清空——20:43 包实锤） */
            Object.keys(charFiles).forEach(function (p) { entries[p] = charFiles[p]; });
            SLOG('角色图打包 ' + Object.keys(charFiles).length + ' 个文件');
            Object.keys(pngByPath).forEach(function (p) { entries[p] = pngByPath[p]; });
            /* v134 MYT-0012 F-09：绑定场景组一并打包（scenes.json + scenes/<名>.<ext>）。
             * 读不到/没绑定不打包（与 marks.json 顶层 scene_group 缺失一致，TC-917 兼容）。 */
            try {
                var sgId = localStorage.getItem('moyutai-scene-sg-' + currentProject);
                if (sgId && window.ASSETS && window.ASSETS.sceneExportPlan) {
                    var splan = await window.ASSETS.sceneExportPlan(sgId);
                    if (splan.ok && splan.images.length) {
                        entries['scenes.json'] = new TextEncoder().encode(JSON.stringify(splan.json, null, 2));
                        splan.images.forEach(function (im) {
                            entries['scenes/' + im.name + '.' + im.ext] = im.u8;
                        });
                        SLOG('场景包打包 ' + splan.images.length + ' 张（组「' + splan.name + '」）');
                    }
                }
            } catch (eSc) { SLOG('场景打包失败（不阻塞）：' + (eSc && eSc.message || eSc)); }
            bytes = window.fflate.zipSync(entries, { level: 6 });
        } else {
            bytes = new TextEncoder().encode(text);
        }
        return { ok: true, name: name, bytes: bytes };
    }

    window.__sceneMarksExport = { run: sceneExportMarks };
    /* v134 MYT-0012 F-08：3D 工程选场景组——存 moyutai-scene-sg-<工程>（组id）+ -def（默认图名），
     * marks 导出（scene_group/scene 顶层）与场景包打包（F-09）同源读取。 */
    /* v139 ④：两级选择（老板 22:47：先选组，再选组内场景图，绑默认图）——
     * 选完组立即弹第二级 pickScene；-def 就是 3D 工程默认图，之前只有读取没有写入 UI。 */
    /* v142：3D 工程场景绑定 = { g: 组id, d: 默认图名 }，存 localStorage（键规则不变，老工程兼容）。
     * readBinding 读当前值；applyBinding 写回并保证「清空 = 删键」（与 v140 行为一致）。 */
    function readBinding() {
        return { g: localStorage.getItem('moyutai-scene-sg-' + currentProject) || '', d: localStorage.getItem('moyutai-scene-sg-' + currentProject + '-def') || '' };
    }
    function bindingOpWrite(key, b) {
        if (b.g) localStorage.setItem(key, b.g); else localStorage.removeItem(key);
        if (b.d) localStorage.setItem(key + '-def', b.d); else localStorage.removeItem(key + '-def');
    }
    /* 命令对象：进入引擎历史队列（与机位/人偶编辑同队列）。do 写 after，undo 写 before。
     * 回调 refresh 用于撤销后刷新打开着的弹窗下拉；弹窗已关时无副作用。 */
    function makeBindingOp(project, key, before, after, refresh) {
        var proj = project;
        return {
            name: 'sceneBinding',
            label: '场景绑定',
            do: function () {
                if (currentProject !== proj) return;
                bindingOpWrite(key, after);
                if (refresh) { try { refresh(); } catch (eR) { } }
            },
            undo: function () {
                if (currentProject !== proj) return;
                bindingOpWrite(key, before);
                if (refresh) { try { refresh(); } catch (eR) { } }
            }
        };
    }
    function openScenePickerBar() {
        if (!currentProject) { toast('先打开一个 3D 工程'); return; }
        if (!window.ASSETS) { toast('资产库模块未加载'); return; }
        /* v140：两个同时可见的下拉列表；切组时刷新图片并清理旧默认图。 */
        var project = currentProject;
        var key = 'moyutai-scene-sg-' + project;
        var old = document.getElementById('pjSceneSelectDialog');
        if (old) old.remove();
        var shade = el('div'); shade.id = 'pjSceneSelectDialog';
        shade.style.cssText = 'position:fixed;inset:0;z-index:2200;background:rgba(0,0,0,.7);display:flex;align-items:center;justify-content:center';
        var box = el('div');
        box.style.cssText = 'width:min(92vw,440px);background:#171d29;color:#fff;border-radius:14px;padding:20px;display:flex;flex-direction:column;gap:12px';
        box.appendChild(el('strong', null, '3D 工程场景绑定'));
        box.appendChild(el('label', null, '场景组'));
        var group = el('select'); group.style.cssText = 'width:100%;padding:12px;background:#283246;color:#fff;border-radius:8px';
        box.appendChild(group);
        box.appendChild(el('label', null, '场景图片'));
        var image = el('select'); image.style.cssText = group.style.cssText;
        box.appendChild(image);
        var close = el('button', null, '完成'); close.style.cssText = 'padding:12px;background:#6254cf;color:#fff;border:0;border-radius:8px';
        close.addEventListener('click', function () { shade.remove(); }); box.appendChild(close);
        shade.appendChild(box); document.body.appendChild(shade);
        shade.addEventListener('click', function (ev) { if (ev.target === shade) shade.remove(); });
        function opt(sel, value, text) { var o = document.createElement('option'); o.value = value; o.textContent = text; sel.appendChild(o); }
        opt(group, '', '— 未选择场景组 —');
        window.ASSETS.list().forEach(function (g) { opt(group, g.id, g.name); });
        function refreshImage() {
            image.replaceChildren(); opt(image, '', '— 未选择场景图 —');
            var g = window.ASSETS.get(group.value);
            (g && g.items || []).forEach(function (it) { opt(image, it.name, it.name); });
            image.disabled = !g;
            /* v142：下拉显示值以当前绑定（撤销后会被 op 改写）为准 */
            var saved = readBinding().d || '';
            image.value = (g && (g.items || []).some(function (it) { return it.name === saved; })) ? saved : '';
        }
        var refreshBinding = function () {
            var b = readBinding();
            group.value = window.ASSETS.get(b.g) ? b.g : '';
            refreshImage();
        };
        refreshBinding();
        /* v142：绑定变更走引擎历史命令（edit.add），撤销/重做与机位、人偶同一条队列。
         * 快照 = {g: 组id, d: 默认图名}；do/undo 直接落 localStorage 并刷新下拉，不重放弹窗。 */
        var pushBinding = function (next) {
            var prev = readBinding();
            if (prev.g === next.g && prev.d === next.d) return;
            var op = makeBindingOp(project, key, prev, next, refreshBinding);
            var ev = window.__directorEvents;
            if (ev && ev.fire) {
                /* edit.add 走引擎异步命令队列：先同步落盘（UI/导出立刻一致），
                 * 第二参 =true 告诉队列「已 do 过，别重放」。幂等，重放也无害。 */
                bindingOpWrite(key, next);
                ev.fire('edit.add', op, true);
            } else {
                op.do();
            }
        };
        group.addEventListener('change', function () {
            var gName = group.selectedOptions[0] && group.selectedOptions[0].textContent;
            /* 换组 → 旧默认图清掉（v140 规则不变） */
            pushBinding({ g: group.value, d: '' });
            toast('场景组：' + gName);
        });
        image.addEventListener('change', function () {
            var nm = image.value;
            pushBinding({ g: group.value, d: nm });
            toast(nm ? '默认场景图：' + nm : '已清除默认场景图');
        });
        refreshBinding();
    }
    /* v101b：顶栏「选择卡组」——复用 cgm-sheet 全局卡组选择器（与导演台/音频同源），
     * 选定写 moyutai-scene-cg-<工程>，工程持久化链路已通（saveProject 并入 sceneCharGroupRef） */
    function openGroupPickerBar() {
        if (!currentProject) { toast('先打开一个 3D 工程'); return; }
        if (!window.__openSceneGroupPicker) { toast('卡组选择器未就绪（dock.js 未加载）'); return; }
        window.__openSceneGroupPicker(function (gid, gname) {
            toast('已选卡组「' + (gname || gid) + '」（保存工程后随工程保留）');
        });
    }
    /* v101 MYT-0007：导出按钮动作 —— run + 浏览器下载（fflate zip / 裸 json） */
    async function onExportMarksClick() {
        if (!window.__sceneMarksExport) { toast('导出模块未加载'); return; }
        try {
            showWait('导出 Marks：渲染遮罩…');
            var r = await window.__sceneMarksExport.run();
            hideWait();
            if (!r || !r.ok) return;
            var mime = r.name.endsWith('.zip') ? 'application/zip' : 'application/json';
            /* v103：APK 内走 ShareOut/SaveImage 分享（a[download] 在 Capacitor WebView 会触发 blob: 导航把页面重载——老板真机卡死根因 2）。浏览器兜底 a[download]。 */
            var cap = window.Capacitor;
            var sp = (cap && cap.Plugins && cap.Plugins.SaveImage) || null;
            var u8 = r.bytes instanceof Uint8Array ? r.bytes : new Uint8Array(r.bytes);
            var done = function () { hideWait(); toast('已导出 ' + r.name); };
            if (window.ShareOut && sp) {
                showWait('导出 Marks：唤起分享…');
                window.ShareOut.send({ bytes: u8, filename: r.name, mime: mime })
                    .then(function (res) {
                        done();
                        if (res && res.volumes > 1) toast('已导出 ' + res.volumes + ' 卷');
                    })
                    .catch(function (eSh) {
                        done();
                        toast('分享失败：' + (eSh && eSh.message || eSh), true);
                    });
            } else if (sp && sp.shareFile) {
                showWait('导出 Marks：准备分享…');
                var b64 = '';
                var CH = 32768;
                for (var bi = 0; bi < u8.length; bi += CH) {
                    b64 += btoa(String.fromCharCode.apply(null, u8.subarray(bi, Math.min(bi + CH, u8.length))));
                }
                sp.shareFile({ data: b64, filename: r.name, mime: mime })
                    .then(function () { done(); })
                    .catch(function (eSh2) { done(); toast('分享失败：' + (eSh2 && eSh2.message || eSh2), true); });
            } else {
                hideWait();
                var blob = new Blob([u8], { type: mime });
                var url = URL.createObjectURL(blob);
                var a = document.createElement('a');
                a.href = url;
                a.download = r.name;
                document.body.appendChild(a);
                a.click();
                setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 300);
                toast('已导出 ' + r.name);
            }
        } catch (eExp) {
            hideWait();
            console.error('[scene-export] failed', eExp);
            toast('导出失败：' + (eExp && eExp.message ? eExp.message : '未知错误'));
        }
    }

    async function captureThumb() {
        try {
            var scene = window.scene;
            if (!scene || !scene.events) return null;
            var w = 320, h = 180;
            var data = await scene.events.invoke('render.offscreen', w, h);
            if (!data || !data.length) return null;
            var cv = document.createElement('canvas');
            cv.width = w;
            cv.height = h;
            var ctx = cv.getContext('2d');
            var img = ctx.createImageData(w, h);
            img.data.set(data);
            ctx.putImageData(img, 0, 0);
            var blob = await new Promise(function (r) { cv.toBlob(r, 'image/jpeg', 0.7); });
            if (!blob) return null;
            return new Uint8Array(await blob.arrayBuffer());
        } catch (e) {
            console.warn('[projects] thumb failed', e);
            return null;
        }
    }

    /* ===================== 返回 ===================== */

    function backToProjects() {
        if (!currentProject) { showProjectsPage(); return; }
        var cur = snapshotNow();
        if (L.isDirty(cur, lastSavedSnapshot)) {
            exitDlg.classList.add('open');
        } else {
            showProjectsPage();
        }
    }

    /* ===================== 启动 ===================== */

    function init() {
        build();
        // 先盖住编辑器，等用户选工程（避免空场景闪一下）
        page.classList.add('open');
        refreshList();
        syncGateBadge();

        // v66：闸门探测是异步的，结果可能晚于 init。监听事件再用轮询兜底一次
        document.addEventListener('engine-capability', function () { syncGateBadge(); });
        var tries = 0;
        var t = setInterval(function () {
            syncGateBadge();
            var g = window.__engineGate;
            if ((g && g.probed) || ++tries > 80) clearInterval(t);
        }, 250);

        // 硬件返回键：AV 工作台开着→工作台自己处理；编辑器里退回工程列表，而不是退出 App
        document.addEventListener('backbutton', function (e) {
            var avPage = document.getElementById('avPage');
            if (avPage && avPage.classList.contains('open')) {
                e.preventDefault();
                if (window.__av) window.__av.back();
                return;
            }
            if (currentProject) {
                e.preventDefault();
                backToProjects();
            }
        }, false);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }

    // 调试/测试钩子
    window.__projects = {
        current: function () { return currentProject; },
        save: saveProject,
        open: openProject,
        create: createProject,
        back: backToProjects,
        list: refreshList,
        _dbg: function () { return { multiMode: multiMode, sel: selKeys(), curGroup: curGroup }; },
        _setMulti: setMulti,
        _toggleSel: toggleSel,
        _onGroupNew: onGroupNewClick
    };
})();

/* ============================================================
 * assets-ui.js — 资产库 UI（MYT-0012 v134）
 *
 * 入口：主页「📦 资产库」按钮（projects-ui.js 挂，替代原「🎭 角色卡」直达）
 *   → 资产库抽屉（两个入口卡）：
 *      · 🎭 角色卡库  → 复用 window.__cardgroups.open()（原功能零回归，F-06）
 *      · 🏞 场景资产  → 场景组列表 → 组编辑抽屉（布局参考 cardgroups-ui，F-07）
 *         - 新建组 / 改组名 / 删组
 *         - 组内场景图：导入（图片文件，名=去后缀）/ 删除 / 改名（F-07 属性面板）
 *         - 组导出 zip（scenes.json + scenes/<名>.<ext>）/ 导入 zip（R8 撞名策略）
 *
 * 场景三层选择器（F-08/F-10，打标工程用，暴露给 av-ui/projects-ui）：
 *   ASSETS_UI.pickScene(options) → Promise<{name}|null>  组内选图（下拉）
 *   ASSETS_UI.pickGroup()        → Promise<{id,name}|null> 绑组选择
 *   ASSETS_UI.groupOptions()     → [{id,name}]（下拉数据源）
 *   ASSETS_UI.sceneOptions(gid)  → [{name}]（组内图名列表）
 *
 * 本文件只做 UI 与交互编排；数据全在 assets.js（window.ASSETS）。
 * ============================================================ */
'use strict';
(function () {
    /* v137 根因修复：本 IIFE 里原本没有 dlog，v135 加的 6 处日志全是裸调用 → 真机 ReferenceError。
     * 优先复用 av-common 的通道（[av] 前缀），没有就自己写，绝不抛。 */
    function dlog(msg) {
        try {
            var cm = window.__avCommon;
            if (cm && cm.dlog) { cm.dlog(msg); return; }
            var cap = window.Capacitor;
            var p = cap && cap.Plugins && cap.Plugins.DebugLog;
            if (p && p.append) {
                var r = p.append({ text: '[as] ' + msg });
                if (r && r.catch) r.catch(function () { });
            } else if (window.console && window.console.log) {
                window.console.log('[as] ' + msg);
            }
        } catch (e) { }
    }

    function el(tag, cls, txt) {
        var e = document.createElement(tag);
        if (cls) e.className = cls;
        if (txt != null) e.textContent = txt;
        return e;
    }
    function toast(msg, isErr) {
        var t = el('div', 'ast-toast', msg);
        if (isErr) t.style.color = '#ffb3b3';
        t.style.cssText += ';position:fixed;left:50%;bottom:96px;transform:translateX(-50%);' +
            'background:#1d2432;color:#e6eef9;padding:10px 18px;border-radius:20px;font-size:13px;z-index:4000;' +
            'border:1px solid #2a3345;box-shadow:0 4px 18px rgba(0,0,0,.4);max-width:80vw;text-align:center';
        document.body.appendChild(t);
        setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, 2600);
    }
    function safeFileName(n) {
        return String(n || '').replace(/[\\/:*?"<>|]/g, '_').trim() || 'unnamed';
    }

    var css = document.createElement('style');
    css.textContent = [
        /* 复用 cgm 抽屉骨架，前缀 ast 避免冲突 */
        '.ast-sheet{position:fixed;top:0;right:0;bottom:0;left:0;z-index:2000;display:none;flex-direction:column;justify-content:flex-end}',
        '.ast-sheet.open{display:flex}',
        '.ast-mask{position:absolute;top:0;right:0;bottom:0;left:0;background:rgba(0,0,0,.55)}',
        '.ast-card{position:relative;background:#0b0e14;border-radius:20px 20px 0 0;max-height:92vh;display:flex;flex-direction:column;width:100%}',
        /* v139 ①：键盘避让——软键盘弹起时底部抽屉整体上移（老板 22:47：改名输入框被键盘盖住）。
         * visualViewport.height 收缩量≈键盘高度 → CSS 变量 --kb-h（cardgroups-ui 的 kb hook 写入）。 */
        '.kb-focus-safe .ast-sheet.open{justify-content:flex-start;bottom:auto;height:42vh;height:42dvh;max-height:42vh;overflow:hidden}',
        '.kb-focus-safe .ast-card{max-height:100%;min-height:0;transform:none}',
        '.ast-grab{width:36px;height:4px;border-radius:2px;background:#2a3345;margin:10px auto 0}',
        '.ast-head{display:flex;align-items:center;gap:8px;padding:10px 16px 12px;border-bottom:1px solid #2a3345}',
        '.ast-head .ttl{flex:1;font-size:16px;font-weight:700;color:#e6eef9}',
        '.ast-x{border:none;background:#1d2432;color:#8b98ad;width:30px;height:30px;border-radius:15px;font-size:14px}',
        '.ast-body{flex:1;overflow-y:auto;padding:14px 16px;scrollbar-width:none}',
        '.ast-body::-webkit-scrollbar{display:none}',
        '.ast-foot{padding:10px 16px;border-top:1px solid #2a3345;display:flex;gap:10px}',
        '.ast-foot .btn{flex:1;padding:12px;font-size:14px;border:none;border-radius:10px;font-weight:600;color:#fff;background:#1d2432}',
        '.ast-foot .btn.primary{background:#7c6cf0}',
        '.ast-foot .btn.danger{background:transparent;border:1px solid #e05a5a;color:#e05a5a}',
        /* 入口卡 */
        '.ast-entry{display:flex;align-items:center;gap:12px;background:#161b26;border:1px solid #2a3345;border-radius:14px;padding:16px 13px;margin-bottom:10px}',
        '.ast-entry:active{background:#1d2432}',
        '.ast-entry .ico{width:44px;height:44px;border-radius:12px;background:linear-gradient(135deg,#7c6cf0,#5a8df0);display:flex;align-items:center;justify-content:center;font-size:22px}',
        '.ast-entry .ico.scene{background:linear-gradient(135deg,#3fa87c,#5ad0a2)}',
        '.ast-entry .main{flex:1;min-width:0}',
        '.ast-entry .nm{font-size:15px;font-weight:700;color:#e6eef9;margin-bottom:3px}',
        '.ast-entry .ds{font-size:12px;color:#8b98ad}',
        /* 组条目（与 cg-item 同视觉） */
        '.ast-item{background:#161b26;border:1px solid #2a3345;border-radius:14px;padding:13px;margin-bottom:10px;display:flex;align-items:center;gap:10px}',
        '.ast-item:active{background:#1d2432}',
        '.ast-item .ico{width:44px;height:44px;border-radius:12px;background:linear-gradient(135deg,#3fa87c,#5ad0a2);display:flex;align-items:center;justify-content:center;font-size:20px;flex-shrink:0}',
        '.ast-item .main{flex:1;min-width:0}',
        '.ast-item .nm{font-size:15px;font-weight:700;color:#e6eef9;margin-bottom:3px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
        '.ast-item .mt{font-size:12px;color:#8b98ad}',
        '.ast-item .mt b{color:#5ad0a2;font-weight:600}',
        '.ast-empty{font-size:13px;color:#8b98ad;text-align:center;padding:24px 0}',
        /* 场景图网格 */
        '.ast-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(104px,1fr));gap:10px}',
        '.ast-cell{background:#161b26;border:1px solid #2a3345;border-radius:12px;overflow:hidden}',
        '.ast-cell img{width:100%;height:84px;object-fit:cover;display:block;background:#10141c}',
        '.ast-cell .nmbar{display:flex;align-items:center;padding:6px 8px;gap:4px}',
        '.ast-cell .nm{flex:1;font-size:12px;color:#c3cbd8;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
        '.ast-cell .nm:active{color:#9d8fff}',
        '.ast-cell .del{border:none;background:none;color:#e05a5a;font-size:12px;padding:2px 4px}',
        /* 属性面板（组名/改名，抽屉顶部——F-01 同款「点谁显示谁」模式） */
        '.ast-prop{background:#11151d;border:1px solid #222a3a;border-radius:14px;padding:12px;margin-bottom:12px}',
        '.ast-prop .lab{font-size:13px;font-weight:700;color:#cfe0ff;margin-bottom:8px}',
        '.ast-prop .row{display:flex;gap:8px;margin-top:8px}',
        '.ast-prop input{flex:1;background:#182031;border:1px solid #2a3345;border-radius:9px;padding:9px 12px;color:#e6eef9;font-size:13px;min-width:0}',
        '.ast-prop input:focus{outline:none;border-color:#7c6cf0}',
        '.ast-prop button{border:none;border-radius:9px;padding:9px 14px;font-size:13px;background:#7c6cf0;color:#fff;font-weight:600}',
        '.ast-note{font-size:12px;color:#8b98ad;line-height:1.5;margin:8px 0}',
        '.ast-warn{color:#ffcd85}'
    ].join('\n');
    document.head.appendChild(css);

    var dlgEl = null;

    function close() {
        if (dlgEl && dlgEl.parentNode) dlgEl.parentNode.removeChild(dlgEl);
        dlgEl = null;
    }

    /* v138：真机 WebView 里 window.prompt/confirm 弹一次后会被系统静默抑制
     * （老板 20:55 实锤：改图名第一次弹、之后再点永不弹）。
     * 本模块所有输入/确认一律换成自绘弹层，不再依赖原生对话框。 */
    function dlgPrompt(title, defaultValue) {
        return new Promise(function (resolve) {
            var mask = el('div', 'ast-sheet open');
            mask.style.zIndex = '3500';   /* 盖在当前 sheet 之上 */
            mask.style.background = 'rgba(0,0,0,.62)';
            var card = el('div', 'ast-card');
            card.style.maxHeight = 'none';
            card.style.margin = '0 16px';
            card.style.width = 'auto';
            card.style.alignSelf = 'stretch';
            card.style.borderRadius = '16px';
            card.appendChild(el('div', 'ast-grab'));
            var head = el('div', 'ast-head');
            head.appendChild(el('div', 'ttl', title));
            card.appendChild(head);
            var body = el('div', 'ast-body');
            body.style.padding = '14px 16px 4px';
            var input = el('input');
            input.style.cssText = 'width:100%;box-sizing:border-box;background:#182031;border:1px solid #2a3345;border-radius:9px;padding:11px 13px;color:#e6eef9;font-size:15px';
            input.value = defaultValue != null ? String(defaultValue) : '';
            body.appendChild(input);
            card.appendChild(body);
            var foot = el('div', 'ast-foot');
            var okB = el('button', 'btn primary', '确定');
            var noB = el('button', 'btn', '取消');
            foot.appendChild(noB); foot.appendChild(okB);
            card.appendChild(foot);
            mask.appendChild(card);
            document.body.appendChild(mask);
            var done = false;
            var finish = function (v) {
                if (done) return; done = true;
                mask.parentNode.removeChild(mask);
                resolve(v);
            };
            okB.addEventListener('click', function () { finish(String(input.value || '')); });
            noB.addEventListener('click', function () { finish(null); });
            mask.addEventListener('click', function (e) { if (e.target === mask) finish(null); });
            input.addEventListener('keydown', function (e) {
                if (e.key === 'Enter') finish(String(input.value || ''));
                if (e.key === 'Escape') finish(null);
            });
            setTimeout(function () { try { input.focus(); } catch (e0) { } }, 60);
        });
    }
    function dlgConfirm(title, message, okText) {
        return new Promise(function (resolve) {
            var mask = el('div', 'ast-sheet open');
            mask.style.zIndex = '3500';
            mask.style.background = 'rgba(0,0,0,.62)';
            var card = el('div', 'ast-card');
            card.style.maxHeight = 'none';
            card.style.margin = '0 16px';
            card.style.width = 'auto';
            card.style.alignSelf = 'stretch';
            card.style.borderRadius = '16px';
            card.appendChild(el('div', 'ast-grab'));
            var head = el('div', 'ast-head');
            head.appendChild(el('div', 'ttl', title));
            card.appendChild(head);
            var body = el('div', 'ast-body');
            body.style.padding = '14px 16px 4px';
            body.appendChild(el('div', 'ast-note', message || ''));
            card.appendChild(body);
            var foot = el('div', 'ast-foot');
            var okB = el('button', 'btn danger', okText || '删除');
            var noB = el('button', 'btn primary', '取消');
            foot.appendChild(noB); foot.appendChild(okB);
            card.appendChild(foot);
            mask.appendChild(card);
            document.body.appendChild(mask);
            var done = false;
            var finish = function (v) {
                if (done) return; done = true;
                mask.parentNode.removeChild(mask);
                resolve(v);
            };
            okB.addEventListener('click', function () { finish(true); });
            noB.addEventListener('click', function () { finish(false); });
            mask.addEventListener('click', function (e) { if (e.target === mask) finish(false); });
        });
    }
    function sheet(title) {
        close();
        dlgEl = el('div', 'ast-sheet open');
        var mask = el('div', 'ast-mask');
        mask.addEventListener('click', close);
        var card = el('div', 'ast-card');
        card.appendChild(el('div', 'ast-grab'));
        var head = el('div', 'ast-head');
        head.appendChild(el('div', 'ttl', title));
        var x = el('button', 'ast-x', '✕');
        x.addEventListener('click', close);
        head.appendChild(x);
        card.appendChild(head);
        var body = el('div', 'ast-body');
        card.appendChild(body);
        dlgEl.appendChild(mask);
        dlgEl.appendChild(card);
        document.body.appendChild(dlgEl);
        return { card: card, body: body, setTitle: function (t) { head.querySelector('.ttl').textContent = t; } };
    }

    /* ================= 资产库主页（入口页） ================= */
    function openLibrary() {
        if (!window.ASSETS) { toast('资产库模块未加载', true); return; }
        var s = sheet('📦 资产库');
        /* 角色卡库入口（F-06：原角色卡按钮移入资产库） */
        var eCard = el('div', 'ast-entry');
        eCard.appendChild(el('div', 'ico', '🎭'));
        var mCard = el('div', 'main');
        mCard.appendChild(el('div', 'nm', '角色卡库'));
        mCard.appendChild(el('div', 'ds', '角色卡组管理与打标'));
        eCard.appendChild(mCard);
        eCard.addEventListener('click', function () {
            close();
            if (window.__cardgroups && window.__cardgroups.open) window.__cardgroups.open();
            else toast('卡组模块未加载', true);
        });
        s.body.appendChild(eCard);

        /* 场景资产入口 */
        var eScene = el('div', 'ast-entry');
        eScene.appendChild(el('div', 'ico scene', '🏞'));
        var mScene = el('div', 'main');
        mScene.appendChild(el('div', 'nm', '场景资产'));
        mScene.appendChild(el('div', 'ds', '场景组 / 场景图管理（打标绑定用）'));
        eScene.appendChild(mScene);
        eScene.addEventListener('click', function () { openSceneGroups(); });
        s.body.appendChild(eScene);
    }

    /* ================= 场景组列表 ================= */
    function openSceneGroups() {
        var s = sheet('🏞 场景资产');
        var foot = el('div', 'ast-foot');
        var newBtn = el('button', 'btn primary', '＋ 新建场景组');
        newBtn.addEventListener('click', function () {
            dlgPrompt('新场景组名称', '').then(function (nm) {
                if (nm == null) return;
                nm = nm.trim();
                var r = window.ASSETS.create(nm);
                if (!r.ok) { toast(r.reason, true); return; }
                renderList();
                toast('已创建「' + nm + '」');
            });
        });
        var impBtn = el('button', 'btn', '📥 导入 zip');
        impBtn.addEventListener('click', function () { importSceneZip(null, function () { renderList(); }); });
        foot.appendChild(impBtn);
        foot.appendChild(newBtn);
        s.card.appendChild(foot);

        function renderList() {
            s.body.innerHTML = '';
            var groups = window.ASSETS.list();
            if (!groups.length) {
                s.body.appendChild(el('div', 'ast-empty', '暂无场景组。新建一套，或导入场景包 zip'));
                return;
            }
            groups.forEach(function (g) {
                var it = el('div', 'ast-item');
                it.appendChild(el('div', 'ico', '🏞'));
                var m = el('div', 'main');
                m.appendChild(el('div', 'nm', g.name));
                m.appendChild(el('div', 'mt', '场景图 ' + ((g.items || []).length) + ' 张'));
                it.appendChild(m);
                it.addEventListener('click', function () { openSceneGroup(g.id); });
                s.body.appendChild(it);
            });
        }
        renderList();
    }

    /* ================= 组编辑抽屉（属性面板 + 图网格） ================= */
    function openSceneGroup(gid) {
        var g = window.ASSETS.get(gid);
        if (!g) { toast('组不存在', true); return; }
        var s = sheet('🏞 ' + g.name);

        /* 属性面板（F-07：改组名） */
        var prop = el('div', 'ast-prop');
        prop.appendChild(el('div', 'lab', '组属性'));
        var rowN = el('div', 'row');
        var nameIn = el('input');
        nameIn.value = g.name;
        nameIn.placeholder = '组名';
        var renB = el('button', '', '改组名');
        renB.addEventListener('click', function () {
            var r = window.ASSETS.rename(gid, nameIn.value);
            if (!r.ok) { toast(r.reason, true); return; }
            s.setTitle('🏞 ' + nameIn.value.trim());
            toast('已改组名');
        });
        rowN.appendChild(nameIn);
        rowN.appendChild(renB);
        prop.appendChild(rowN);
        s.body.appendChild(prop);

        /* 图网格 */
        var grid = el('div', 'ast-grid');
        s.body.appendChild(grid);
        var note = el('div', 'ast-note', '点图名改图名；组内改名后，已绑定工程下次打开时会提示批量更新引用。');
        s.body.appendChild(note);

        function renderGrid() {
            grid.innerHTML = '';
            var gg = window.ASSETS.get(gid);
            var items = (gg && gg.items) || [];
            if (!items.length) {
                grid.appendChild(el('div', 'ast-empty', '组内还没有场景图，点下方「导入图片」'));
                return;
            }
            items.forEach(function (it) {
                var cell = el('div', 'ast-cell');
                var img = el('img');
                img.alt = it.name;
                window.ASSETS.imgGet(gid, it.name).then(function (du) {
                    if (du) img.src = du;
                });
                cell.appendChild(img);
                var bar = el('div', 'nmbar');
                var nm = el('div', 'nm', it.name);
                nm.title = '点击改名';
                nm.addEventListener('click', function () {
                    dlgPrompt('改图名（组内唯一，改名后已绑定工程下次打开时可批量更新）', it.name).then(function (nn) {
                        if (nn == null) return;
                        window.ASSETS.imgRename(gid, it.name, nn.trim()).then(function (r) {
                            if (!r.ok) { toast(r.reason, true); return; }
                            renderGrid();
                            toast('已改名；已绑定工程下次打开时可批量更新引用');
                        });
                    });
                });
                bar.appendChild(nm);
                var del = el('button', 'del', '删');
                del.addEventListener('click', function () {
                    dlgConfirm('删除场景图', '删除场景图「' + it.name + '」？（导出 zip 是唯一备份）', '删除').then(function (yes) {
                        if (!yes) return;
                        window.ASSETS.imgDel(gid, it.name).then(function () { renderGrid(); });
                    });
                });
                bar.appendChild(del);
                cell.appendChild(bar);
                grid.appendChild(cell);
            });
        }
        renderGrid();

        var foot = el('div', 'ast-foot');
        var impB = el('button', 'btn', '🖼 导入图片');
        impB.addEventListener('click', function () {
            var inp = document.createElement('input');
            inp.type = 'file';
            inp.accept = 'image/*';
            inp.multiple = true;
            inp.addEventListener('change', function () {
                var files = Array.prototype.slice.call(inp.files || []);
                if (!files.length) return;
                var done = 0, fail = 0;
                var next = function () {
                    if (!files.length) {
                        renderGrid();
                        toast('导入完成：成功 ' + done + (fail ? '，失败 ' + fail : ''));
                        return;
                    }
                    var f = files.shift();
                    var rd = new FileReader();
                    rd.onload = function () {
                        var nm = f.name.replace(/\.[^.]+$/, '');
                        dlog('[assets-ui] img import name=' + nm + ' file=' + f.name + ' type=' + f.type + ' dataUrl=' + (rd.result || '').length + 'B');
                        /* v137：同步抛错也要计数 + 提示 + 继续下一条。以前 imgAdd 一抛，整个导入循环静默死掉，
                         * 既没 toast 也没日志（真机 20:02:30 那条 Uncaught ReferenceError 就是这么来的）。 */
                        var pAdd;
                        try { pAdd = window.ASSETS.imgAdd(gid, nm, rd.result); }
                        catch (e) {
                            fail++;
                            dlog('[assets-ui] img import THROW name=' + nm + ' : ' + (e && e.message || e));
                            toast('「' + nm + '」导入失败：' + (e && e.message || e), true);
                            next();
                            return;
                        }
                        pAdd.then(function (r) {
                            if (r.ok) { done++; dlog('[assets-ui] img import OK name=' + nm); }
                            else { fail++; dlog('[assets-ui] img import FAIL name=' + nm + ' : ' + (r && r.reason)); toast(r.reason || ('「' + nm + '」导入失败'), true); }
                            next();
                        }, function (e) {
                            fail++;
                            dlog('[assets-ui] img import ERR name=' + nm + ' : ' + (e && e.message || e));
                            toast('「' + nm + '」导入失败：' + (e && e.message || e), true);
                            next();
                        });
                    };
                    rd.onerror = function () { fail++; dlog('[assets-ui] img import read ERR file=' + f.name); next(); };
                    rd.readAsDataURL(f);
                };
                next();
            });
            inp.click();
        });
        var zipB = el('button', 'btn', '📤 导出 zip');
        zipB.addEventListener('click', function () { exportSceneZip(gid); });
        var zipIn = el('button', 'btn', '📥 导入 zip');
        zipIn.addEventListener('click', function () { importSceneZip(gid, function () { renderGrid(); }); });
        var delB = el('button', 'btn danger', '🗑 删除组');
        delB.addEventListener('click', function () {
            dlgConfirm('删除场景组', '删除场景组「' + g.name + '」？组内全部场景图与音频记录一并清除（导出 zip 是唯一备份）。', '删除').then(function (yes) {
                if (!yes) return;
                window.ASSETS.remove(gid).then(function () {
                    close();
                    toast('已删除组');
                });
            });
        });
        foot.appendChild(impB);
        foot.appendChild(zipB);
        foot.appendChild(zipIn);
        foot.appendChild(delB);
        s.card.appendChild(foot);
    }

    /* ================= zip 导出（scenes.json + scenes/<名>.<ext>） ================= */
    function exportSceneZip(gid) {
        window.ASSETS.sceneExportPlan(gid).then(function (plan) {
            if (plan.ok) dlog('[assets-ui] sceneExportPlan group=' + plan.name + ' images=' + plan.images.length + ' orphan=' + plan.orphan);
            if (!plan.ok) { toast(plan.reason, true); return; }
            if (!plan.images.length) { toast('组内没有场景图可导出', true); return; }
            var entries = { 'scenes.json': new TextEncoder().encode(JSON.stringify(plan.json, null, 2)) };
            plan.images.forEach(function (im) {
                entries['scenes/' + im.name + '.' + im.ext] = im.u8;
            });
            if (window.Prog) window.Prog.show('打包场景组…');
            window.fflate.zip(entries, function (err, zipped) {
                if (err) { if (window.Prog) window.Prog.hide(); toast('打包失败', true); return; }
                if (window.Prog) window.Prog.done('已编码 ' + zipped.length + ' B');
                var sp = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.SaveImage;
                var fname = 'scenes-' + safeFileName(plan.name) + '.zip';
                if (window.ShareOut && sp && window.ShareOut.send) {
                    window.ShareOut.send({
                        bytes: zipped,
                        filename: fname,
                        mime: 'application/zip',
                        onProgress: function (p, msg) { if (window.Prog) window.Prog.set(0.9 + p * 0.1, msg); }
                    }).then(function () {
                        if (window.Prog) window.Prog.done('已导出');
                        toast('已导出 ' + fname);
                    }).catch(function () { toast('导出失败', true); });
                } else {
                    var a = document.createElement('a');
                    a.href = URL.createObjectURL(new Blob([zipped], { type: 'application/zip' }));
                    a.download = fname;
                    a.click();
                    setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
                }
            });
        });
    }

    /* ================= zip 导入（R8：同名组合并/同名图跳过报数） ================= */
    function importSceneZip(targetGid, onDone) {
        var inp = document.createElement('input');
        inp.type = 'file';
        inp.accept = '.zip';
        inp.addEventListener('change', function () {
            var f = inp.files && inp.files[0];
            if (!f) return;
            var rd = new FileReader();
            rd.onload = function () {
                try {
                    window.fflate.unzip(new Uint8Array(rd.result), {}, function (err, unzipped) {
                        if (err) { dlog('[assets-ui] scene zip import unzip ERR: ' + (err && err.message || err)); toast('解压失败', true); return; }
                        var keys = Object.keys(unzipped || {});
                        dlog('[assets-ui] scene zip import unzip OK keys=' + keys.length + ' keys0-5=' + keys.slice(0, 5).join(','));
                        var jk = keys.filter(function (k) { return /(^|\/)scenes\.json$/i.test(k); })[0];
                        if (!jk) { toast('zip 里没有 scenes.json', true); return; }
                        var data;
                        try { data = JSON.parse(new TextDecoder().decode(unzipped[jk])); }
                        catch (e) { toast('scenes.json 解析失败', true); return; }
                        /* imgMap：带前缀 + 纯名双键（与 cardgroups-ui 导入同款） */
                        var imgMap = {};
                        keys.forEach(function (k) {
                            if (!/^scenes\//i.test(k) || /scenes\.json$/i.test(k)) return;
                            imgMap[k] = unzipped[k];
                            imgMap[k.replace(/^scenes\//i, '')] = unzipped[k];
                        });
                        var existing = targetGid ? window.ASSETS.get(targetGid) : window.ASSETS.findByName(data.name);
                        var plan = window.ASSETS.importSceneZipPlan(data, imgMap, existing || null);
                        dlog('[assets-ui] import plan target=' + (plan.targetName || '') + ' newGroup=' + plan.newGroup + ' add=' + plan.add.length + ' skip=' + plan.skip.length);
                        plan.skip.forEach(function (sk) { dlog('[assets-ui]   skip: ' + sk.name + ' <- ' + sk.reason); });
                        if (!plan.ok) { toast(plan.reason, true); return; }
                        /* 数守恒核对（TC-922）：skip + add === zip scenes 数 */
                        var zipCount = (data.scenes || []).length;
                        if (plan.add.length + plan.skip.length !== zipCount) {
                            toast('导入异常：跳过 ' + plan.skip.length + ' + 补入 ' + plan.add.length +
                                ' ≠ 包内 ' + zipCount + '，已中止', true);
                            return;
                        }
                        var msg = plan.newGroup
                            ? ('新建组「' + plan.targetName + '」，补入 ' + plan.add.length + ' 张')
                            : ('并入组「' + plan.targetName + '」：补入 ' + plan.add.length +
                               '，同名跳过 ' + plan.skip.length);
                        dlgConfirm('导入场景包', msg + '。', '导入').then(function (yes) {
                            if (!yes) return;
                            plan.targetGid = existing ? existing.id : '';
                            window.ASSETS.applySceneZipPlan(plan).then(function (r) {
                                dlog('[assets-ui] apply result ok=' + r.ok + ' added=' + r.added + ' skipped=' + r.skipped + ' failed=' + r.failed + ' warn=' + (r.warnings || []).length);
                                if (!r.ok && !r.added) { toast('导入失败' + (r.failed ? '（' + r.failed + ' 条）' : ''), true); return; }
                                var t = r.added
                                    ? ('已导入：补入 ' + r.added + '，同名跳过 ' + r.skipped)
                                    : ('没有补入任何图：包内 ' + r.skipped + ' 张全部与组内同名跳过（若这不是预期，换个组名再导入）');
                                if (r.warnings && r.warnings.length) t += '；⚠ ' + r.warnings.join('；');
                                toast(t);
                                if (onDone) onDone();
                            });
                        });
                    });
                } catch (e) { toast('读取失败：' + (e && e.message || e), true); }
            };
            rd.readAsArrayBuffer(f);
        });
        inp.click();
    }

    /* ================= 打标工程场景选择器（F-08/F-10 挂点） ================= */
    function groupOptions() {
        if (!window.ASSETS) return [];
        /* v138：把 items 一并带出——pickGroup 渲染读 g.items.length 显示「场景图 N 张」，
         * 之前只给 id+name，所有组永远显示 0 张（老板 20:55 实锤「场景图0张」）。 */
        return window.ASSETS.list().map(function (g) { return { id: g.id, name: g.name, items: g.items || [] }; });
    }
    function sceneOptions(gid) {
        var g = window.ASSETS && window.ASSETS.get(gid);
        return g ? (g.items || []).map(function (x) { return x.name; }) : [];
    }
    /* pickScene({groupId, current, allowClear}) → Promise<{name}|null|null>
     * 返回 {name} 选了；null 关闭未选；{name:null} 用户点了「清除」（allowClear 时） */
    function pickScene(opts) {
        opts = opts || {};
        return new Promise(function (resolve) {
            var list = sceneOptions(opts.groupId);
            if (!list.length) { toast('绑定组内没有场景图', true); resolve(null); return; }
            var s = sheet('选择场景图');
            var foot = el('div', 'ast-foot');
            if (opts.allowClear) {
                var clr = el('button', 'btn danger', '清除设置（继承上层）');
                clr.addEventListener('click', function () { close(); resolve({ name: null }); });
                foot.appendChild(clr);
            }
            var cancel = el('button', 'btn', '取消');
            cancel.addEventListener('click', function () { close(); resolve(null); });
            foot.appendChild(cancel);
            s.card.appendChild(foot);
            list.forEach(function (nm) {
                var it = el('div', 'ast-item');
                it.appendChild(el('div', 'ico', '🏞'));
                var m = el('div', 'main');
                m.appendChild(el('div', 'nm', nm + (nm === opts.current ? '（当前）' : '')));
                it.appendChild(m);
                it.addEventListener('click', function () { close(); resolve({ name: nm }); });
                s.body.appendChild(it);
            });
        });
    }
    /* pickGroup() → Promise<{id,name}|null> */
    function pickGroup() {
        return new Promise(function (resolve) {
            var list = groupOptions();
            if (!list.length) { toast('还没有场景组，先到资产库·场景资产新建', true); resolve(null); return; }
            var s = sheet('选择场景组');
            var cancel = el('button', 'btn', '取消');
            cancel.addEventListener('click', function () { close(); resolve(null); });
            var foot = el('div', 'ast-foot');
            foot.appendChild(cancel);
            s.card.appendChild(foot);
            list.forEach(function (g) {
                var it = el('div', 'ast-item');
                it.appendChild(el('div', 'ico', '🏞'));
                var m = el('div', 'main');
                m.appendChild(el('div', 'nm', g.name));
                m.appendChild(el('div', 'mt', '场景图 ' + ((g.items || []).length) + ' 张'));
                it.appendChild(m);
                it.addEventListener('click', function () { close(); resolve({ id: g.id, name: g.name }); });
                s.body.appendChild(it);
            });
        });
    }

    window.ASSETS_UI = {
        open: openLibrary,
        openSceneGroups: openSceneGroups,
        groupOptions: groupOptions,
        sceneOptions: sceneOptions,
        pickScene: pickScene,
        confirmSceneRename: function (project, pairs) {
            var names = (pairs || []).map(function (p) { return '「' + p.from + '」→「' + p.to + '」'; });
            return dlgConfirm('同步场景引用', '工程「' + project + '」检测到已改名的场景图：' + names.join('、') + '。是否批量更新引用？（取消保持旧值）', '更新');
        },
        pickGroup: pickGroup
    };
})();

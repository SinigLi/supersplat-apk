/* v59 实装 M2：cardgroups-ui.js 全量重写（原型 r3 形态 → APK 实装）
 * 三层 UI：
 *  A. 卡组列表（开始页「🎭 角色卡」入口）：组卡片（头像/名称/角色数/词条数）+ 新建
 *  B. 组编辑抽屉（sheet）：改名、角色卡（头像 📷/名称/标签/删除）、添加角色、
 *     📖 词库（两段式分组：默认原角色描述/替换角色描述 + 自定义分组）、导出 zip/json、导入、删除组
 *  C. 词库 sheet：分组卡（组名/删组）+ 词 chips 逐条删 + 组内添加行 + 新建分组
 * 图片：input image → canvas 256 cover → jpeg dataURL 存卡
 * zip：fflate 打包 charcards.json + chars/<safe>.jpg；导入 .json/.zip 双格式
 * 依赖：CC（charcards v2）、CCG（多套卡组）、fflate（已在 index.html）
 */
(function () {
    'use strict';
/* v144: focus-only keyboard-safe sheet. No native plugin or IME/viewport height dependency.
 * Android WebView may overlay keyboard without resizing either viewport. Keep editors in top
 * 42% of the screen while an input inside a sheet is focused; scroll within the sheet. */
(function(){
  if(window.__kbLiftInit)return;window.__kbLiftInit=true;
  var timer=0;
  function isEditor(e){return e && /^(INPUT|TEXTAREA)$/.test(e.tagName) &&
    e.closest && e.closest('.cgm-sheet.open, .ast-sheet.open');}
  function apply(){
    var e=document.activeElement, on=!!isEditor(e);
    document.body.classList.toggle('kb-focus-safe',on);
    if(on) setTimeout(function(){
      if(document.activeElement!==e)return;
      var container=e.closest('.cgm-body, .ast-body');
      if(container && e.scrollIntoView)e.scrollIntoView({block:'center',behavior:'instant'});
    },180);
  }
  document.addEventListener('focusin',function(e){if(isEditor(e.target))apply();});
  document.addEventListener('focusout',function(){clearTimeout(timer);timer=setTimeout(apply,80);});
  apply();
})();
    /* v59i：真机排障日志（Capacitor DebugLog，[cg] 前缀；与 [av] 同通道） */
    function dlog(msg) {
        try {
            var cap = window.Capacitor;
            var p = cap && cap.Plugins && cap.Plugins.DebugLog;
            if (p && p.append) {
                var r = p.append({ text: '[cg] ' + msg });
                if (r && r.catch) r.catch(function () { });
            }
            if (window.__MOYUTAI_DEBUG_LOGS) window.__MOYUTAI_DEBUG_LOGS.push('[cg] ' + msg);
        } catch (e) { }
    }
    /* JS 错误兜底捕获（真机 WebView 静默异常排障） */
    window.addEventListener('error', function (ev) {
        dlog('JS ERROR: ' + (ev.message || '?') + ' @' + (ev.filename || '?').split('/').pop() + ':' + ev.lineno);
    });
    window.addEventListener('unhandledrejection', function (ev) {
        dlog('PROMISE REJECT: ' + ((ev.reason && ev.reason.message) || ev.reason || '?'));
    });
    var dlgEl = null;

    function el(tag, cls, txt) {
        var e = document.createElement(tag);
        if (cls) e.className = cls;
        if (txt != null) e.textContent = txt;
        return e;
    }
    function toast(msg, isErr) {
        var t = el('div', 'av-toast' + (isErr ? ' av-toast-err' : ''), msg);
        document.body.appendChild(t);
        setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, 2600);
    }
    /* v148 修复：本文件此前裸调用 safeFileName()，但该函数只存在于 charcards.js / assets-ui.js 的 IIFE 内部，
     * 严格模式下直接 ReferenceError → 导出时音频分支整段抛错被 catch，zip 里没有音频条目（老板 12-18 20:49 真机日志）。
     * 优先复用 CC.safeFileName（与 chars_full 图片名必须完全同规则，否则音频与原图对不上、PC 侧 resolve_char_audio 也认不到）。 */
    function safeFileName(n) {
        if (window.CC && typeof window.CC.safeFileName === 'function') return window.CC.safeFileName(n);
        return String(n == null ? '' : n).replace(/[\\/:*?"<>|\s]+/g, '_') || 'unnamed';
    }
    /* v149：音频文件主名 = 角色原名原样（图片仍走 safeFileName，两者不冲突：后缀不同）。
     * PC resolve_char_audio 按 norm_text(name) + ".wav|.mp3" 找文件，只 NFC + 去首尾空白；
     * 用 safeFileName 会把空格/斜杠换成 _，PC 找不到。只拒绝路径分隔符（防 zip slip）。 */
    function audioFileName(n) {
        var s = String(n == null ? '' : n).replace(/^[\s\u3000]+|[\s\u3000]+$/g, '');
        return { ok: !/[\\/:*?"<>|\u0000-\u001f]/.test(s) && s !== '.' && s !== '..', name: s };
    }

    /* ---- 样式（v59 移动端规范：sheet 抽屉/大触控目标/卡片化） ---- */
    var css = document.createElement('style');
    css.textContent = [
        '.cgm-sheet{position:fixed;top:0;right:0;bottom:0;left:0;z-index:2000;display:none;flex-direction:column;justify-content:flex-end}',
        '.cgm-sheet.open{display:flex}',
        '.cgm-mask{position:absolute;top:0;right:0;bottom:0;left:0;background:rgba(0,0,0,.55)}',
        '.cgm-card{position:relative;background:#0b0e14;border-radius:20px 20px 0 0;max-height:92vh;display:flex;flex-direction:column;padding-bottom:env(safe-area-inset-bottom,0px)}',
        /* v139 ①：键盘避让（同 assets-ui .ast-card） */
        '.kb-focus-safe .cgm-sheet.open{justify-content:flex-start;bottom:auto;height:42vh;height:42dvh;max-height:42vh;overflow:hidden}',
        '.kb-focus-safe .cgm-card{max-height:100%;min-height:0;transform:none;padding-bottom:0}',
        '.cgm-grab{width:36px;height:4px;border-radius:2px;background:#2a3345;margin:10px auto 0}',
        '.cgm-head{display:flex;align-items:center;gap:8px;padding:10px 16px 12px;border-bottom:1px solid #2a3345}',
        '.cgm-head .ttl{flex:1;font-size:16px;font-weight:700;color:#e6eef9}',
        '.cgm-head input.ttl{background:none;border:none;color:#e6eef9;min-width:0;padding:0}',
        '.cgm-x{border:none;background:#1d2432;color:#8b98ad;width:30px;height:30px;border-radius:15px;font-size:14px;flex-shrink:0}',
        '.cgm-body{flex:1;overflow-y:auto;padding:14px 16px;scrollbar-width:none}',
        '.cgm-body::-webkit-scrollbar{display:none}',
        '.cgm-foot{padding:10px 16px;border-top:1px solid #2a3345;display:flex;gap:10px}',
        '.cgm-foot .btn{flex:1;padding:12px;font-size:14px;border:none;border-radius:10px;font-weight:600;color:#e6eef9;background:#1d2432}',
        '.cgm-foot .btn.primary{background:#7c6cf0}',
        '.cgm-foot .btn.danger{background:transparent;border:1px solid #e05a5a;color:#e05a5a}',
        '.cg-item{background:#161b26;border:1px solid #2a3345;border-radius:14px;padding:13px;margin-bottom:12px;display:flex;align-items:center;gap:12px}',
        '.cg-item:active{background:#1d2432}',
        '.cg-ico{width:44px;height:44px;border-radius:12px;background:linear-gradient(135deg,#7c6cf0,#5a8df0);display:flex;align-items:center;justify-content:center;font-size:22px;flex-shrink:0}',
        '.cg-main{flex:1;min-width:0}',
        '.cg-name{font-size:15px;font-weight:700;color:#e6eef9;margin-bottom:3px}',
        '.cg-meta{font-size:12px;color:#8b98ad}',
        '.cg-meta b{color:#9d8fff;font-weight:600}',
        '.cgm-row{display:flex;gap:8px;margin-top:8px}',
        '.cgm-row input{flex:1;background:#161b26;border:1px solid #2a3345;border-radius:9px;padding:9px 12px;font-size:14px;color:#e6eef9;min-width:0}',
        '.cgm-row input:focus{outline:none;border-color:#7c6cf0}',
        '.cgm-row button{border:none;border-radius:9px;padding:9px 14px;font-size:13px;background:#7c6cf0;color:#fff;font-weight:600}',
        '.ch-card{background:#161b26;border:1px solid #2a3345;border-radius:14px;padding:13px;margin-bottom:12px}',
        '.ch-head{display:flex;align-items:center;gap:10px}',
        '.ch-ava-wrap{position:relative;width:44px;height:44px;flex-shrink:0}',
        '.ch-ava{width:44px;height:44px;border-radius:22px;object-fit:cover;display:block;border:1px solid #2a3345}',
        '.ch-ava-ph{width:44px;height:44px;border-radius:22px;background:linear-gradient(135deg,#5a8df0,#7c6cf0);display:flex;align-items:center;justify-content:center;font-weight:800;font-size:16px;color:#fff}',
        '.ch-cam{position:absolute;right:-4px;bottom:-2px;border:none;border-radius:9px;width:20px;height:20px;font-size:11px;background:#1d2432;color:#e6eef9;padding:0;line-height:1}',
        '.ch-rmimg{position:absolute;left:-4px;top:-2px;border:none;border-radius:9px;width:18px;height:18px;font-size:10px;background:#e05a5a;color:#fff;padding:0;line-height:1}',
        '.ch-name{flex:1;font-size:15px;font-weight:700;color:#e6eef9;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
        '.ch-tag{font-size:11px;background:rgba(124,108,240,.18);color:#9d8fff;border-radius:6px;padding:3px 8px}',
        '.ch-del{border:none;background:none;color:#e05a5a;font-size:13px;padding:4px 6px}',
        '.wd-group{background:#161b26;border:1px solid #2a3345;border-radius:14px;padding:13px;margin-bottom:12px}',
        '.wd-head{display:flex;align-items:center;margin-bottom:8px}',
        '.wd-name{flex:1;font-size:14px;font-weight:700;color:#9d8fff}',
        '.wd-del{border:none;background:none;color:#8b98ad;font-size:12px;padding:4px 6px}',
        '.wd-chiprow{display:flex;flex-wrap:wrap;gap:6px}',
        '.wd-chip{display:inline-flex;align-items:center;gap:5px;background:#1d2432;border-radius:8px;padding:6px 10px;font-size:13px;color:#e6eef9}',
        '.wd-chip button{border:none;background:none;color:#8b98ad;font-size:12px;padding:0}',
        '.wd-empty{font-size:12px;color:#8b98ad;padding:4px 0 8px}',
        '.cgm-empty{font-size:13px;color:#8b98ad;text-align:center;padding:24px 0}',
        /* v89 段打标面板：已选芯片 + 下拉添加（老板：原来复选框太丑） */
        '.avs-sec{background:#11151d;border:1px solid #222a3a;border-radius:14px;padding:12px;margin-bottom:10px}',
        '.avs-pickhead{display:flex;align-items:center;gap:8px;margin-bottom:10px}',
        '.avs-picklabel{font-size:13px;font-weight:700;color:#c3cbd8}',
        '.avs-pickcnt{font-size:11px;color:#9d8fff;background:rgba(124,108,240,.16);border-radius:8px;padding:2px 8px}',
        '.avs-spk{font-size:11px;color:#8b98ad;margin-left:auto;background:#182031;border-radius:8px;padding:2px 8px}',
        '.avs-chips{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px;min-height:32px}',
        '.avs-chip-empty{font-size:12px;color:#7d8698;padding:7px 0}',
        '.avs-chip{display:inline-flex;align-items:center;gap:7px;background:#182031;border:1px solid #2a3345;border-radius:20px;padding:4px 5px 4px 4px}',
        '.avs-chip-ava{width:26px;height:26px;border-radius:50%;object-fit:cover;display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:700;color:#fff;background:linear-gradient(135deg,#7c6cf0,#5a8df0);flex-shrink:0}',
        '.avs-chip-name{font-size:13px;color:#e6eef9;max-width:32vw;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
        '.avs-chip-x{border:none;background:transparent;color:#8b98ad;font-size:12px;width:20px;height:20px;border-radius:10px;line-height:1;padding:0;flex-shrink:0}',
        '.avs-chip-x:active{background:#2a3345;color:#e05a5a}',
        '.avs-addrow{display:flex;gap:8px;align-items:center}',
        '.avs-selwrap{position:relative;flex:1;min-width:0}',
        '.avs-selwrap:after{content:"";position:absolute;right:14px;top:50%;width:7px;height:7px;' +
            'border-right:1.5px solid #8b98ad;border-bottom:1.5px solid #8b98ad;' +
            'transform:translateY(-70%) rotate(45deg);pointer-events:none}',
        '.avs-addsel{width:100%;box-sizing:border-box;appearance:none;-webkit-appearance:none;background:#182031;border:1px solid #2a3345;border-radius:10px;color:#e6eef9;font-size:14px;padding:11px 32px 11px 12px}',
        '.avs-addsel:focus{outline:none;border-color:#7c6cf0}',
        '.avs-addbtn{border:none;border-radius:10px;background:#7c6cf0;color:#fff;font-size:13px;font-weight:600;padding:11px 14px;flex-shrink:0}',
        '.avs-addbtn[disabled]{background:#2a3345;color:#7d8698}',
        '.avs-lab{font-size:13px;font-weight:700;color:#cfe0ff;margin:10px 0 6px;display:flex;align-items:center;gap:6px}','.avs-lab::before{content:\'\';width:3px;height:12px;background:#6f9dff;border-radius:2px;flex-shrink:0}',
        '.avs-src{background:#182031;border-radius:10px;padding:9px 11px;font-size:12px;color:#c3cbd8;margin-bottom:12px;line-height:1.5}',
        '.avs-ta{width:100%;box-sizing:border-box;background:#182031;color:#e6eef9;border:1px solid #2a3345;border-radius:10px;padding:10px 11px;font-size:13px;resize:vertical;min-height:74px;line-height:1.5}',
        '.avs-ta:focus{outline:none;border-color:#7c6cf0}',
        '.avs-regen{display:flex;align-items:center;gap:8px;margin-top:12px;font-size:12px;color:#c3cbd8}',
    ].join('\n');
    document.head.appendChild(css);

    function close() { if (dlgEl && dlgEl.parentNode) dlgEl.parentNode.removeChild(dlgEl); dlgEl = null; }

    /* ============ A+B：卡组列表 + 组编辑抽屉 ============ */
    var curGroupId = null;

    function open() {
        dlog('open: CCG=' + !!window.CCG + ' CC=' + !!window.CC + ' groups=' + (window.CCG ? window.CCG.list().length : '?'));
        if (!window.CCG || !window.CC) { toast('卡组模块未加载', true); dlog('open ABORT: modules missing'); return; }
        if (dlgEl) return;
        dlgEl = el('div', 'cgm-sheet open');
        dlgEl.innerHTML =
            '<div class="cgm-mask"></div>' +
            '<div class="cgm-card">' +
            '<div class="cgm-grab"></div>' +
            '<div class="cgm-head"><div class="ttl">🎭 角色卡库</div><button class="cgm-x" data-close>✕</button></div>' +
            '<div class="cgm-body"><div id="cgmList"></div></div>' +
            '<div class="cgm-foot">' +
            '<button class="btn" id="cgmNew">＋ 新建卡组</button>' +
            '<button class="btn" id="cgmImgFolder">📁 导入图片文件夹</button>' +
            '<button class="btn" id="cgmImportZip">导入文件</button>' +
            '</div></div></div>';
        document.body.appendChild(dlgEl);
        dlgEl.querySelector('.cgm-mask').addEventListener('click', close);
        dlgEl.querySelector('[data-close]').addEventListener('click', close);
        dlgEl.querySelector('#cgmNew').addEventListener('click', function () {
            var nm = window.prompt('新卡组名称：');
            if (!nm) return;
            var r = window.CCG.create(nm.trim());
            if (!r) { toast('名称已存在', true); return; }
            renderList(); openGroup(r.id);
        });
        dlgEl.querySelector('#cgmImgFolder').addEventListener('click', function () { importImageFolder(); });
        dlgEl.querySelector('#cgmImportZip').addEventListener('click', function () { importFile(null); });
        renderList();
        dlog('open done: sheet appended');
    }

    function renderList() {
        if (!dlgEl) return;   /* v61f: 角色卡面板没打开时（脚本/后台导入）不碰 DOM */
        dlog('renderList: groups=' + window.CCG.list().length);
        var v = dlgEl.querySelector('#cgmList');
        v.innerHTML = '';
        var groups = window.CCG.list();
        if (!groups.length) v.appendChild(el('div', 'cgm-empty', '暂无卡组。新建一套，或「📁 导入图片文件夹」批量建角色'));
        groups.forEach(function (g) {
            var d = g.data;
            var row = el('div', 'cg-item');
            row.appendChild(el('div', 'cg-ico', '🎭'));
            var main = el('div', 'cg-main');
            main.appendChild(el('div', 'cg-name', g.name));
            var words = (d.descGroups || []).reduce(function (n, w) { return n + w.items.length; }, 0);
            main.appendChild(el('div', 'cg-meta', '')).innerHTML = '<b>' + d.cards.length + '</b> 个角色 · ' + words + ' 个描述词';
            row.appendChild(main);
            var ed = el('button', 'chip', '编辑');
            ed.style.cssText = 'border:none;border-radius:8px;padding:6px 10px;font-size:12px;background:#1d2432;color:#8b98ad';
            ed.addEventListener('click', function (e) { e.stopPropagation(); openGroup(g.id); });
            row.appendChild(ed);
            row.addEventListener('click', function () { openGroup(g.id); });
            v.appendChild(row);
        });
    }

    /* ---- B：组编辑抽屉 ---- */
    function openGroup(id) {
        dlog('openGroup: ' + id);
        curGroupId = id;
        var data = window.CCG.get(id);
        if (!data) { toast('卡组不存在', true); dlog('openGroup ABORT: no data'); return; }
        var sh = el('div', 'cgm-sheet open');
        sh.innerHTML =
            '<div class="cgm-mask"></div>' +
            '<div class="cgm-card">' +
            '<div class="cgm-grab"></div>' +
            '<div class="cgm-head">' +
            '<input class="ttl" id="cgmGrpName" placeholder="卡组名称">' +
            '<button class="cgm-x" id="cgmWords" title="描述词库">📖</button>' +
            '<button class="cgm-x" data-close2>✕</button>' +
            '</div>' +
            '<div class="cgm-body">' +
            '<div id="cgmCards"></div>' +
            '<div class="cgm-row"><input id="cgmNewCharName" placeholder="新角色名"><input id="cgmNewCharTag" placeholder="标签(可选)" style="max-width:110px"><button id="cgmAddChar">添加</button></div>' +
            '</div>' +
            '<div class="cgm-foot">' +
            '<button class="btn" id="cgmGrpExport">导出</button>' +
            '<button class="btn" id="cgmGrpImport">导入</button>' +
            '<button class="btn danger" id="cgmGrpDel">删除组</button>' +
            '<button class="btn primary" id="cgmGrpDone">完成</button>' +
            '</div></div></div>';
        document.body.appendChild(sh);
        sh.querySelector('.cgm-mask').addEventListener('click', function () { sh.parentNode.removeChild(sh); renderList(); });
        sh.querySelector('[data-close2]').addEventListener('click', function () { sh.parentNode.removeChild(sh); renderList(); });
        sh.querySelector('#cgmGrpName').value = window.CCG.nameOf(id);
        sh.querySelector('#cgmGrpName').addEventListener('change', function () {
            var nm = this.value.trim(); if (!nm) return;
            if (!window.CCG.rename(id, nm)) toast('改名失败（重名？）', true);
            else { toast('已改名'); renderList(); }
        });
        sh.querySelector('#cgmAddChar').addEventListener('click', function () {
            var nm = sh.querySelector('#cgmNewCharName').value.trim();
            var tag = sh.querySelector('#cgmNewCharTag').value.trim();
            if (!nm) { toast('先填角色名', true); return; }
            try { window.CC.addCard(data, nm, tag); } catch (e) { toast(e.message, true); return; }
            window.CCG.saveData(id, data);
            sh.querySelector('#cgmNewCharName').value = ''; sh.querySelector('#cgmNewCharTag').value = '';
            renderCards(sh, id, data); renderList(); toast('已添加 ' + nm);
        });
        sh.querySelector('#cgmWords').addEventListener('click', function () { openWords(id); });
        sh.querySelector('#cgmGrpExport').addEventListener('click', function () { exportGroup(id); });
        sh.querySelector('#cgmGrpImport').addEventListener('click', function () { importFile(id, sh); });
        sh.querySelector('#cgmGrpDel').addEventListener('click', function () {
            var nm = window.CCG.nameOf(id);
            if (!window.confirm('删除卡组「' + nm + '」？')) return;
            window.CCG.remove(id);
            sh.parentNode.removeChild(sh); renderList(); toast('已删除 ' + nm);
        });
        sh.querySelector('#cgmGrpDone').addEventListener('click', function () {
            sh.parentNode.removeChild(sh); renderList();
        });
        renderCards(sh, id, data);
    }

    function renderCards(sh, id, data) {
        var v = sh.querySelector('#cgmCards');
        v.innerHTML = '';
        if (!data.cards.length) v.appendChild(el('div', 'cgm-empty', '还没有角色。下面添加第一个'));
        data.cards.forEach(function (c) {
            var card = el('div', 'ch-card');
            var head = el('div', 'ch-head');
            var wrap = el('div', 'ch-ava-wrap');
            if (c.img) {
                var img = el('img', 'ch-ava'); img.src = c.img; wrap.appendChild(img);
                var rm = el('button', 'ch-rmimg', '✕');
                rm.addEventListener('click', function () {
                    window.CC.setCardImg(data, c.id, null);
                    try { delete c.imgFull; if (window.CGFull && window.CGFull.del) window.CGFull.del(id, c.id).catch(function () { }); } catch (eRM) { }
                    window.CCG.saveData(id, data);
                    renderCards(sh, id, data); toast('已清除图片');
                });
                wrap.appendChild(rm);
            } else {
                wrap.appendChild(el('div', 'ch-ava-ph', c.name.charAt(0)));
            }
            var cam = el('button', 'ch-cam', '📷');
            cam.addEventListener('click', function () {
                var inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*';
                inp.addEventListener('change', function () {
                    var f = inp.files && inp.files[0]; if (!f) return;
                    var rd = new FileReader();
                    rd.onload = function () {
                        var im = new Image();
                        im.onload = function () {
                            var S = 256, cv = document.createElement('canvas'); cv.width = S; cv.height = S;
                            var cx = cv.getContext('2d');
                            var sc = Math.max(S / im.width, S / im.height);
                            var w = im.width * sc, hh = im.height * sc;
                            cx.drawImage(im, (S - w) / 2, (S - hh) / 2, w, hh);
                            window.CC.setCardImg(data, c.id, cv.toDataURL('image/jpeg', 0.82));
                            /* v160 老板 10:52：选图必须同时保留完整原图（imgFull），否则导出没有 chars_full/ 原图；
                             * saveData 会把 imgFull 剥离进 IndexedDB（CGFull），localStorage 仍只留 256 头像。 */
                            if (typeof rd.result === 'string' && rd.result.indexOf('data:image') === 0) c.imgFull = rd.result;
                            window.CCG.saveData(id, data);
                            renderCards(sh, id, data); toast('已更新 ' + c.name + ' 的图片');
                        };
                        im.src = rd.result;
                    };
                    rd.readAsDataURL(f);
                });
                inp.click();
            });
            wrap.appendChild(cam);
            head.appendChild(wrap);
            /* v134 MYT-0012 F-01：点名进属性面板（改名/音频绑定/试听） */
            var nmEl = el('div', 'ch-name', c.name);
            nmEl.title = '点击编辑属性（名称/音频）';
            nmEl.style.cursor = 'pointer';
            nmEl.addEventListener('click', function () {
                openCardProps(id, data, c.id, function () { renderCards(sh, id, data); });
            });
            head.appendChild(nmEl);
            if (c.tag) head.appendChild(el('span', 'ch-tag', c.tag));
            var del = el('button', 'ch-del', '删除');
            del.addEventListener('click', function () {
                if (!window.confirm('删除角色「' + c.name + '」？')) return;
                window.CC.removeCard(data, c.id);
                window.CCG.saveData(id, data);
                renderCards(sh, id, data); renderList(); toast('已删除');
            });
            head.appendChild(del);
            card.appendChild(head);
            v.appendChild(card);
        });
    }

    /* ---- C：词库抽屉 ---- */
    function openWords(id) {
        var data = window.CCG.get(id);
        if (!data) return;
        /* v69 修复（老板 2026-11-15：「默认词组不显示，只有新建分组才突然冒出两组」）：
         * 旧代码 CC.normalize(data) 丢了返回值，而 normalize 以前返回新对象，
         * data 本身没被补 descGroups，所以 v1 素材一打开就是「暂无分组」；
         * 点「新建分组」走 addGroup → ensureGroups 才真的补上两组。
         * 现在两道保险：① 用返回值 ② normalize 也会就地写回入参。 */
        data = window.CC.normalize(data) || data;
        window.CCG.saveData(id, data);
        var sh = el('div', 'cgm-sheet open');
        sh.innerHTML =
            '<div class="cgm-mask"></div>' +
            '<div class="cgm-card">' +
            '<div class="cgm-grab"></div>' +
            '<div class="cgm-head"><div class="ttl">📖 描述词库</div><button class="cgm-x" data-close3>✕</button></div>' +
            '<div class="cgm-body">' +
            '<div id="cgmWords"></div>' +
            '<div class="cgm-row"><input id="cgmNewGrp" placeholder="新分组名"><button id="cgmAddGrp">新建分组</button></div>' +
            '</div></div></div>';
        document.body.appendChild(sh);
        var closeWords = function () {
            window.CCG.saveData(id, data);
            sh.parentNode.removeChild(sh);
        };
        sh.querySelector('.cgm-mask').addEventListener('click', closeWords);
        sh.querySelector('[data-close3]').addEventListener('click', closeWords);
        sh.querySelector('#cgmAddGrp').addEventListener('click', function () {
            var nm = sh.querySelector('#cgmNewGrp').value.trim();
            if (!nm) { toast('先填分组名', true); return; }
            try { window.CC.addGroup(data, nm); } catch (e) { toast(e.message, true); return; }
            window.CCG.saveData(id, data);
            sh.querySelector('#cgmNewGrp').value = '';
            renderWords(sh, data); toast('已新建分组 ' + nm);
        });
        renderWords(sh, data);
    }

    function renderWords(sh, data) {
        dlog('renderWords: groups=' + (data.descGroups || []).length);
        var v = sh.querySelector('#cgmWords');
        v.innerHTML = '';
        if (!data.descGroups.length) v.appendChild(el('div', 'cgm-empty', '暂无分组'));
        data.descGroups.forEach(function (grp) {
            var box = el('div', 'wd-group');
            var head = el('div', 'wd-head');
            head.appendChild(el('div', 'wd-name', grp.name));
            var del = el('button', 'wd-del', '删组');
            del.addEventListener('click', function () {
                if (!window.confirm('删除分组「' + grp.name + '」及其 ' + grp.items.length + ' 个词？')) return;
                window.CC.removeGroup(data, grp.name);
                window.CCG.saveData(sh ? sh.id || null : null, data) /* noop */;
                window.CCG.saveData(curGroupId, data);
                renderWords(sh, data); toast('已删除分组');
            });
            head.appendChild(del);
            box.appendChild(head);
            if (!grp.items.length) box.appendChild(el('div', 'wd-empty', '（暂无词汇）'));
            else {
                var chips = el('div', 'wd-chiprow');
                grp.items.forEach(function (w, wi) {
                    var chip = el('span', 'wd-chip');
                    chip.appendChild(el('span', null, w));
                    var rm = el('button', null, '✕');
                    rm.addEventListener('click', function () {
                        window.CC.removeWord(data, grp.name, w);
                        window.CCG.saveData(curGroupId, data);
                        renderWords(sh, data);
                    });
                    chip.appendChild(rm);
                    chips.appendChild(chip);
                });
                box.appendChild(chips);
            }
            var row = el('div', 'cgm-row');
            var inp = el('input'); inp.placeholder = '新词汇';
            var btn = el('button', null, '添加');
            btn.addEventListener('click', function () {
                try { window.CC.addWord(data, grp.name, inp.value); } catch (e) { toast(e.message, true); return; }
                window.CCG.saveData(curGroupId, data);
                renderWords(sh, data);
            });
            row.appendChild(inp); row.appendChild(btn);
            box.appendChild(row);
            v.appendChild(box);
        });
    }

    /* ---- v59k：导入图片文件夹 → 角色卡组 ----
     * 选文件夹 → 列图片（jpg/jpeg/png/webp）→ 同名取第一张 → 逐张缩 256 头像 → 建同名卡组
     * 图片文件名（去扩展名）= 角色名；组名 = 文件夹名（同名组覆盖）
     */
    function importImageFolder() {
        var p = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.MediaServer;
        if (!p || !p.pickFolder) { toast('需要 APK 环境（MediaServer 插件）', true); return; }
        toast('选择包含角色图的文件夹');
        var treeUriStr = null;
        p.pickFolder().then(function (r) {
            if (!r || !r.uri) return;   /* 用户取消 */
            treeUriStr = r.uri;
            var folderName = (r.name || '导入卡组').split('/').pop() || '导入卡组';
            dlog('imgFolder picked: ' + folderName + ' tree=' + String(r.uri).slice(0, 60));
            return p.listFiles({ uri: r.uri }).then(function (ls) {
                var files = (ls && ls.files) || [];
                var seen = {};
                var picked = [];
                files.sort(function (a, b) { return a.name < b.name ? -1 : 1; });
                files.forEach(function (f) {
                    var base = f.name.replace(/\.[^.]+$/, '');
                    if (seen[base]) return;   /* 重名取第一张 */
                    seen[base] = true;
                    if (!f.uri) { dlog('imgFolder skip no-uri: ' + f.name); return; }   /* 修复后 listFiles 必带 uri */
                    var mExt = (/\.(jpg|jpeg|png|webp|gif|bmp)$/i.exec(f.name) || ['', 'png'])[1].toLowerCase();
                    picked.push({ name: base, uri: f.uri, docId: f.docId, ext: mExt, raw: f });
                });
                if (!picked.length) { toast('该文件夹没有图片（支持 jpg/png/webp）', true); return; }
                dlog('imgFolder files=' + picked.length + '/' + files.length);
                return buildCardsFromImages(folderName, picked, p, treeUriStr);
            });
        }).catch(function (e) {
            dlog('imgFolder ERR: ' + (e && e.message || e));
            toast('导入失败：' + (e && e.message || e), true);
        });
    }

    function buildCardsFromImages(folderName, picked, p, treeUriStr) {
        var cards = { schema: 'moyutai.charcards.v1', orig_char_descs: [], dest_char_descs: [], cards: [] };
        var idx = 0, ok = 0, fail = 0;
        var S2 = 256;
        var total = picked.length;
        if (window.Prog) window.Prog.show('导入角色图片 (0/' + total + ')');
        function next() {
            if (idx >= picked.length) {
                if (window.Prog) window.Prog.set(1, '保存卡组…');
                var r = window.CCG.importPack(folderName, cards);
                if (!r) { toast('保存卡组失败', true); return; }
                dlog('imgFolder done: ok=' + ok + ' fail=' + fail + ' group=' + folderName);
                if (window.Prog) window.Prog.done('已导入 ' + ok + ' 个角色');
                toast(ok ? '已导入 ' + ok + ' 个角色' + (fail ? '（' + fail + ' 张读取失败）' : '') : '没有可用图片', !ok);
                renderList();
                return;
            }
            var it = picked[idx++];
            if (window.Prog) window.Prog.set((idx - 1) / total, '处理 ' + it.name);
            p.readBytes({ uri: it.uri, tree: treeUriStr, docId: it.docId }).then(function (rb) {
                var im = new Image();
                im.onload = function () {
                    try {
                        var cv = document.createElement('canvas'); cv.width = S2; cv.height = S2;
                        var cx = cv.getContext('2d');
                        var sc = Math.max(S2 / im.width, S2 / im.height);
                        cx.drawImage(im, (S2 - im.width * sc) / 2, (S2 - im.height * sc) / 2, im.width * sc, im.height * sc);
                        var card = { id: 'c' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36), name: it.name, tag: '' };
                        card.img = cv.toDataURL('image/jpeg', 0.82);
                        /* v60c：原图完整保留（导出时进 chars_full/） */
                        card.imgFull = 'data:image/' + (it.ext || 'png') + ';base64,' + rb.base64;
                        cards.cards.push(card);
                        ok++;
                    } catch (e) { fail++; dlog('imgFolder decode ERR ' + it.name + ': ' + e.message); }
                    setTimeout(next, 0);
                };
                im.onerror = function () { fail++; dlog('imgFolder img ERR: ' + it.name); setTimeout(next, 0); };
                im.src = 'data:image/*;base64,' + rb.base64;
            }).catch(function (e) {
                fail++; dlog('imgFolder read ERR ' + it.name + ': ' + (e && e.message || e));
                setTimeout(next, 0);
            });
        }
        next();
    }

    /* ---- 导出/导入（json + zip 双格式，fflate） ---- */
    function dataUrlToU8(dataUrl) {
        var b64 = dataUrl.split(',')[1];
        var bin = atob(b64);
        var u8 = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
        return u8;
    }
    function u8ToDataUrl(u8) {
        var bin = '';
        var CH = 0x8000;
        for (var i = 0; i < u8.length; i += CH) bin += String.fromCharCode.apply(null, u8.subarray(i, i + CH));
        return 'data:image/jpeg;base64,' + btoa(bin);
    }
    function u8ToB64(u8) {
        var CH = 0x8000, out = [], pos = 0;
        while (pos < u8.length) {
            out.push(String.fromCharCode.apply(null, u8.subarray(pos, pos + CH)));
            pos += CH;
        }
        return btoa(out.join(''));
    }

    /* v61f：导出前把 IndexedDB 里的原图并回内存数据（localStorage 版本已被 stripFull 剥掉） */
    function mergeFulls(data, fulls) {
        var data2 = JSON.parse(JSON.stringify(data));
        var n = 0;
        (data2.cards || []).forEach(function (c) {
            if (fulls && fulls[c.id]) { c.imgFull = fulls[c.id]; n++; }
        });
        dlog('export: merged originals=' + n);
        return data2;
    }

    function exportGroup(id) {
        dlog('exportGroup: ' + id);
        var data = window.CCG.get(id);
        var nm = window.CCG.nameOf(id);
        if (!data) return;
        /* v60d：原图在 IDB（localStorage 只留头像）——导出前合并 */
        var doExport = function (data2) {
            exportGroupInner(id, data2, nm);
        };
        if (window.CGFull && window.CGFull.all) {
            window.CGFull.all(id).then(function (fulls) {
                doExport(mergeFulls(data, fulls));
            }).catch(function (e) {
                dlog('exportGroup fulls read ERR: ' + (e && e.message || e));
                doExport(data);   /* 降级：只导头像 */
            });
        } else {
            doExport(data);
        }
    }

    function exportGroupInner(id, data, nm) {
        /* v136：inline=false——zip 已带 chars/ + chars_full/ 二进制条目，JSON 内嵌 dataURL 是纯冗余
         * （老板实测 charcards.json 23.4MB：11 张卡 imgFull 内嵌占 22.2MB） */
        var plan = window.CC.exportPlan(data, { inline: false });
        if (window.Prog) window.Prog.show('导出卡组…');
        var jsonU8 = new TextEncoder().encode(JSON.stringify(plan.json, null, 2));
        dlog('export: json=' + jsonU8.length + 'B cards=' + plan.json.cards.length +
            ' inlineFull=' + plan.json.cards.filter(function (c) { return !!c.imgFull; }).length +
            ' images=' + plan.images.length);
        var entries = { 'charcards.json': jsonU8 };
        /* v134 MYT-0012 F-04：组内绑了音频的卡 → chars_full/<角色名>.<ext> 进包（v136 起，与角色原图同目录同主名）。
         * 音频字节在 IndexedDB（ASSETS.auAll），按 cardId 取；无音频的卡不产生条目。
         * 音频读取异步 → 读完（或失败降级）再进 doExportEntry 打包。 */
        var goExport = function () { doExportEntry(data, nm, jsonU8, plan, entries); };
        if (window.ASSETS && window.ASSETS.auAll) {
            window.ASSETS.auAll(id).then(function (aus) {
                var keys = Object.keys(aus || {});
                var byId = {};
                (data.cards || []).forEach(function (c) { byId[c.id] = c; });
                keys.forEach(function (cid) {
                    var cd = byId[cid];
                    var rec = aus[cid];
                    if (!cd || !rec || !rec.bytes) return;
                    var ext = rec.ext || (/\.(mp3|wav)$/i.exec(rec.name || '') || [])[1] || 'mp3';
                    /* v136 老板指令：音频直接落 chars_full/<角色名>.<原后缀>——与 PC 音频替换链
                     * resolve_char_audio 找的 chars_full/<名>.<wav|mp3> 同目录同主名，解包即用零手工。
                     * 与原图 <名>.png 不同后缀不冲突。v147：audio/ 旧目录彻底废弃，导出/导入都只认 chars_full/。
                     * v149：主名用 audioFileName（原名原样），不再用 safeFileName——见上方说明。 */
                    var fn = audioFileName(cd.name);
                    if (!fn.ok) { dlog('export: audio name unsafe card=' + cid); return; }
                    entries['chars_full/' + fn.name + '.' + ext] = new Uint8Array(rec.bytes);
                });
                dlog('export: audio entries=' + Object.keys(entries).filter(function (k) { return /^chars_full\/[^/]+\.(mp3|wav)$/i.test(k); }).length);
                goExport();
            }).catch(function (e) {
                dlog('export: audio read ERR ' + (e && e.message || e));
                toast('音频读取失败，本次导出不含音频', true);
                goExport();
            });
        } else {
            goExport();
        }
    }
    /* v134 MYT-0012 F-04：打包入口（音频条目已在 entries 里由 exportGroupInner 塞入） */
    function doExportEntry(data, nm, jsonU8, plan, entries) {
        var done = function () {
            if (window.Prog) window.Prog.set(0.95, '打包 zip…');
            window.fflate.zip(entries, function (err, zipped) {
                if (err) { if (window.Prog) window.Prog.hide(); toast('打包失败', true); return; }
                if (window.Prog) window.Prog.done('已编码 ' + (zipped ? zipped.length : 0) + ' B');
                /* v60b：APK 走原生分享面板（<a download> 在 WebView 无效）；网页保留下载兜底 */
                var sp = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.SaveImage;
                var fname = 'charcards-' + nm + '.zip';
                if (window.ShareOut && sp && window.ShareOut.send) {
                    /* v64：超过 500MB 且环境支持多选分享才切 450MB 分卷；否则整包单发 */
                    dlog('export: share dispatch size=' + zipped.length + ' canSplit=' + window.ShareOut.canSplit());
                    window.ShareOut.send({
                        bytes: zipped,
                        filename: fname,
                        mime: 'application/zip',
                        onProgress: function (p, msg) { if (window.Prog) window.Prog.set(0.95 + p * 0.05, msg); }
                    }).then(function (res) {
                        dlog('export: shareout mode=' + res.mode + ' volumes=' + res.volumes + ' size=' + zipped.length);
                        if (window.Prog) window.Prog.done('已导出 ' + res.volumes + ' 卷');
                        toast(res.volumes > 1
                            ? ('已导出 ' + fname + '（' + res.volumes + ' 卷，需全部下载后一起解压）')
                            : (res.mode === 'single-oversize'
                                ? ('已导出 ' + fname + '（超过传输端上限，可能发送失败）')
                                : ('已导出 ' + fname)));
                    }).catch(function (e) {
                        dlog('export: shareout ERR ' + (e && (e.message || e) || e));
                        if (window.Prog) window.Prog.hide();
                        toast('分享失败：' + (e && e.message || e), true);
                    });
                    return;
                }
                if (sp && sp.shareFile) {
                    var b64 = u8ToB64(zipped);
                    sp.shareFile({ data: b64, filename: fname, mime: 'application/zip' }).then(function () {
                        toast('已导出 ' + fname + '（分享面板）');
                    }).catch(function (e) { toast('分享失败：' + (e && e.message || e), true); });
                    return;
                }
                var blob = new Blob([zipped], { type: 'application/zip' });
                var a = document.createElement('a');
                a.href = URL.createObjectURL(blob);
                a.download = fname;
                a.click();
                toast('已导出 ' + fname);
            });
        };
        if (!plan.images.length) { done(); return; }
        var left = plan.images.length, gi = 0, gt = plan.images.length;
        plan.images.forEach(function (im) {
            entries[im.file] = dataUrlToU8(im.dataUrl);
            left--; gi++;
            if (window.Prog) window.Prog.set(gt ? gi / gt * 0.9 : 0.9, '打包图片 ' + gi + '/' + gt);
            if (left === 0) done();
        });
    }
    function importFile(groupId, parentSheet) {
        var inp = document.createElement('input');
        inp.type = 'file'; inp.accept = '*/*'; /* SAF 常按 MIME 过滤，锁死 .zip 会导致导出的 zip 选不到 */
        inp.addEventListener('change', function () {
            var f = inp.files && inp.files[0]; if (!f) { dlog('import: no file'); return; }
            dlog('import: file=' + f.name + ' size=' + f.size + ' type=' + (f.type || '?'));
            var rd = new FileReader();
            rd.onload = function () {
                try {
                    if (window.Prog) window.Prog.show('\u5bfc\u5165\u5361\u7ec4\u2026');
                    /* v61c：按魔数判 zip（分享面板保存后可能丢掉扩展名） */
                    var isZip = false;
                    if (rd.result instanceof ArrayBuffer) {
                        var head = new Uint8Array(rd.result.slice(0, 4));
                        isZip = (head[0] === 0x50 && head[1] === 0x4B) ||
                                /^\.(zip|apk)$/i.test(f.name) || /\.zip$/i.test(f.type || '');
                    }
                    dlog('import: mode=' + (isZip ? 'zip' : 'json'));
                    if (isZip) {
                        var bytes = rd.result instanceof ArrayBuffer ? new Uint8Array(rd.result) : null;
                        if (!bytes) { if (window.Prog) window.Prog.hide(); toast('\u8bfb\u6587\u4ef6\u5931\u8d25', true); return; }
                        window.fflate.unzip(bytes, function (err, unzipped) {
                            if (err) { if (window.Prog) window.Prog.hide(); dlog('import: unzip ERR ' + (err && err.message || err)); toast('zip \u89e3\u6790\u5931\u8d25', true); return; }
                            var keys = Object.keys(unzipped || {});
                            dlog('import: zip entries=' + keys.length + ' ' + keys.slice(0, 8).join(','));
                            /* charcards.json 允许在子目录 */
                            var jk = keys.filter(function (k) { return /(^|\/)charcards\.json$/i.test(k); })[0];
                            if (!jk) { if (window.Prog) window.Prog.hide(); dlog('import: no charcards.json in zip'); toast('zip \u91cc\u7f3a charcards.json', true); return; }
                            var data = JSON.parse(new TextDecoder().decode(unzipped[jk]));
                            /* 头像 + 原图都入表；同时放带前缀键和纯文件名键 */
                            var imgMap = {};
                            var audioMap = {};   /* v134 F-05：chars_full/ 里的音频条目，按角色名对号入座（v147 移除 audio/ 旧路径） */
                            keys.forEach(function (k) {
                                /* v147 老板 12-18 18:47：audio/ 旧格式兼容整段删除——那个目录从来没被真正用过。
                                 * 只认 chars_full/<角色名>.mp3|wav（v136 起的唯一格式）。 */
                                /* v136：音频直接在 chars_full/ 里（<角色名>.mp3|wav），按名认回。
                                 * 注意要在转 dataUrl 前拦截：音频不能进 imgMap。 */
                                if (/^chars_full\//i.test(k) && /\.(mp3|wav)$/i.test(k) && !/\/$/.test(k)) {
                                    audioMap[k.replace(/^chars_full\//i, '')] = unzipped[k];
                                    return;
                                }
                                if (!/^chars(_full)?\//i.test(k)) return;
                                var du = u8ToDataUrl(unzipped[k]);
                                imgMap[k] = du;                                   /* chars/GPT.jpg */
                                imgMap[k.replace(/^chars(_full)?\//i, '')] = du;  /* GPT.jpg */
                            });
                            dlog('import: cards=' + ((data.cards || []).length) + ' imgs=' + Object.keys(imgMap).length + ' audios=' + Object.keys(audioMap).length);
                            if (window.Prog) window.Prog.set(0.75, '\u5199\u5165\u5361\u7ec4\u2026');
                            Promise.resolve(applyImport(data, imgMap, groupId, parentSheet, audioMap)).then(function () {
                                if (window.Prog) window.Prog.done('\u5df2\u5bfc\u5165 ' + ((data.cards || []).length) + ' \u4e2a\u89d2\u8272');
                            });
                        });
                        return;
                    }
                    /* JSON 分支：先解码字节（rd.result 是 ArrayBuffer） */
                    var raw = '';
                    try {
                        var u8 = new Uint8Array(rd.result);
                        /* 去 BOM */
                        var s0 = u8.length && u8[0] === 0xEF && u8[1] === 0xBB && u8[2] === 0xBF ? 3 : 0;
                        raw = new TextDecoder('utf-8').decode(u8.subarray(s0));
                    } catch (e0) { raw = String(rd.result || ''); }
                    var jd = JSON.parse(raw);
                    if (!jd || !Array.isArray(jd.cards)) {
                        if (window.Prog) window.Prog.hide();
                        var isMarks = !!(jd && jd.marks && jd.schema);
                        dlog('import: json without cards (marks=' + isMarks + ')');
                        toast(isMarks ? '这是打标 JSON，不含角色卡；请导入导出的 ZIP' : '这个 JSON 里没有角色卡', true);
                        return;
                    }
                    var inline = 0;
                    (jd.cards || []).forEach(function (c) { if (c.img || c.imgFull) inline++; });
                    var refs = (jd.cards || []).filter(function (c) { return c.imgFile || c.imgFullFile; }).length;
                    dlog('import: json cards=' + ((jd.cards || []).length) + ' inlineImgs=' + inline + ' fileRefs=' + refs);
                    if (window.Prog) window.Prog.set(0.7, '\u5199\u5165\u5361\u7ec4\u2026');
                    Promise.resolve(applyImport(jd, {}, groupId, parentSheet)).then(function () {
                        if (window.Prog) window.Prog.done('\u5df2\u5bfc\u5165');
                    });
                    if (refs && !inline) {
                        var noImg = (jd.cards || []).filter(function (c) { return !c.img; }).length;
                        if (noImg) toast('角色已导入，但 ' + noImg + ' 个角色没带图片（该 JSON 仅引用路径）；请改导入导出的 ZIP', true);
                        else toast('已导入');
                    }
                } catch (e) { if (window.Prog) window.Prog.hide(); dlog('import: ERR ' + (e && (e.message || e))); toast('\u5bfc\u5165\u5931\u8d25: ' + (e && e.message), true); }
            };
            /* v61c：一律先读 ArrayBuffer，再按魔数决定 zip/json */
            rd.readAsArrayBuffer(f);
        });
        inp.click();
    }

    /* v61f: 借用同名角色的图片时必须同时读 IndexedDB 原图。
     * 原因（debug_27）：CCG.list() 返回的是 localStorage 里的精简数据，imgFull 早在
     * CCG.saveData() 时被 CGFull.stripFull() 剥到 IDB 了 —— 只读 list() 永远借不到原图，
     * 导入旧 JSON 时表现为 "borrowed avatars=11" 但原图一张没回来，再导出自然也没有 chars_full。 */
    function borrowAvatars(v2) {
        var lib = window.CCG.list();
        var jobs = lib.map(function (g) {
            var one = {};
            var pFull = (window.CGFull && window.CGFull.all)
                ? window.CGFull.all(g.id).catch(function (e) {
                    dlog('import: fulls read ERR ' + (e && e.message || e));
                    return {};
                })
                : Promise.resolve({});
            return pFull.then(function (fulls) {
                (g.data && g.data.cards || []).forEach(function (c) {
                    var cur = one[c.name] || (one[c.name] = {});
                    if (c.img && !cur.img) cur.img = c.img;
                    var full = (fulls && fulls[c.id]) || c.imgFull || null;
                    if (full && !cur.imgFull) cur.imgFull = full;
                });
                return one;
            });
        });
        return Promise.all(jobs).then(function (maps) {
            var byName = {};
            maps.forEach(function (m) {
                Object.keys(m).forEach(function (nm) {
                    var tgt = byName[nm] || (byName[nm] = {});
                    if (!tgt.img && m[nm].img) tgt.img = m[nm].img;
                    if (!tgt.imgFull && m[nm].imgFull) tgt.imgFull = m[nm].imgFull;
                });
            });
            var filled = 0, filledFull = 0;
            (v2.cards || []).forEach(function (c) {
                var s = byName[c.name];
                if (!s) return;
                if (!c.img && s.img) { c.img = s.img; filled++; }
                if (!c.imgFull && s.imgFull) { c.imgFull = s.imgFull; filledFull++; }
            });
            dlog('import: borrowed avatars=' + filled + ' originals=' + filledFull);
            return filledFull;
        });
    }

    function applyImport(data, imgMap, groupId, parentSheet, audioMap) {
        /* 目标：有 groupId（组内导入）→ 覆写该组；无 → 新建卡组 */
        var v2 = window.CC.importFromParts(data, imgMap);
        var missing = (v2.cards || []).filter(function (c) { return !c.img; }).length;
        if (missing) dlog('import: cards without avatar=' + missing);
        return borrowAvatars(v2).catch(function (e) {
            dlog('import: borrow ERR ' + (e && e.message || e));
            return 0;
        }).then(function () {
            var gid;
            if (groupId) {
                gid = groupId;
            } else {
                var r = window.CCG.importPack('导入卡组 ' + new Date().toISOString().slice(0, 10), v2);
                if (!r) { toast('导入失败', true); return; }
                gid = r.id;
                toast('已导入为新卡组');
            }
            window.CCG.saveData(gid, v2);
            /* v134 MYT-0012 F-05：音频认回——chars_full/<角色名>.<ext> 按名对号入座（v147 起只认这个目录）。
             * 同名音频替换（R8）；组内无同名角色则报数不静默。 */
            var auNames = Object.keys(audioMap || {});
            if (auNames.length && window.ASSETS) {
                var unmatched = [];
                var matched = 0;
                var jobs = auNames.map(function (an) {
                    var nm = String(an).replace(/\.[^.]+$/, '');
                    var card = (v2.cards || []).filter(function (x) { return x.name === nm; })[0];
                    if (!card) { unmatched.push(an); return Promise.resolve(); }
                    var mime = /\.wav$/i.test(an) ? 'audio/wav' : 'audio/mpeg';
                    return window.ASSETS.auPut(gid, card.id, audioMap[an], mime, an).then(function () {
                        var cc = (v2.cards || []).filter(function (x) { return x.id === card.id; })[0];
                        if (cc) cc.audioFile = an;
                        matched++;
                    });
                });
                return Promise.all(jobs).then(function () {
                    window.CCG.saveData(gid, v2);
                    if (matched) dlog('import: audio matched=' + matched);
                    if (unmatched.length) toast('音频 ' + unmatched.length + ' 个没认回（组内无同名角色）：' + unmatched.slice(0, 3).join('、') + (unmatched.length > 3 ? ' 等' : ''), true);
                    if (parentSheet) renderCards(parentSheet, gid, window.CCG.get(gid));
                    renderList();
                });
            }
            if (parentSheet) renderCards(parentSheet, gid, window.CCG.get(gid));
            renderList();
        });
    }

    /* ============================================================
     * v134 MYT-0012 F-01~F-03：角色卡属性面板（音频绑定+试听）
     * 点卡名弹出：名称输入（改名即时保存）、音频选择（限 mp3/wav，
     * 字节进 IndexedDB moyutai-cg-audio，卡数据只存 audioFile 文件名）、
     * 文件名显示、播放/停止按钮。
     * ============================================================ */
    var astAudio = null;   /* 复用的试听 <audio>（全局唯一，切卡即停） */
    function openCardProps(gid, data, cardId, onSaved) {
        if (!window.ASSETS) { toast('资产库模块未加载', true); return; }
        var c = (data.cards || []).filter(function (x) { return x.id === cardId; })[0];
        if (!c) return;
        var dlg = el('div', 'cgm-sheet open');
        dlg.innerHTML =
            '<div class="cgm-mask"></div>' +
            '<div class="cgm-card">' +
            '<div class="cgm-grab"></div>' +
            '<div class="cgm-head"><div class="ttl">⚙️ 属性 — ' + c.name.replace(/[<>&]/g, '') + '</div>' +
            '<button class="cgm-x" data-astx>✕</button></div>' +
            '<div class="cgm-body"><div id="astProp"></div></div>' +
            '<div class="cgm-foot"><button class="btn primary" data-astok>完成</button></div>' +
            '</div>';
        document.body.appendChild(dlg);
        var body = dlg.querySelector('#astProp');
        var closeProps = function () {
            stopAudio();
            window.CCG.saveData(gid, data);
            dlg.parentNode.removeChild(dlg);
            if (onSaved) onSaved();
        };
        dlg.querySelector('[data-astx]').addEventListener('click', closeProps);
        dlg.querySelector('.cgm-mask').addEventListener('click', closeProps);
        dlg.querySelector('[data-astok]').addEventListener('click', closeProps);

        function stopAudio() {
            if (astAudio) { try { astAudio.pause(); } catch (e) { } astAudio = null; }
        }

        /* 名称行
         * v152 老板 12-20：去掉「改名」按钮——名称输入即改（change/失焦保存），
         * 属性面板底部「完成」统一保存退出，不再单独点改名。 */
        var prop = body;
        var lab1 = el('div', 'wd-name', '名称');
        prop.appendChild(lab1);
        var row1 = el('div', 'cgm-row');
        var nameIn = el('input'); nameIn.value = c.name;
        function applyName() {
            var nm = String(nameIn.value || '').trim();
            if (!nm || nm === c.name) return;
            var dup = (data.cards || []).some(function (x) { return x.id !== cardId && x.name === nm; });
            if (dup) { nameIn.value = c.name; toast('组内同名角色已存在，已还原', true); return; }
            if (window.CC.renameCard) window.CC.renameCard(data, cardId, nm);
            else { c.name = nm; }
            window.CCG.saveData(gid, data);
            dlg.querySelector('.ttl').textContent = '⚙️ 属性 — ' + nm;
            toast('已改名 ' + nm);
        }
        nameIn.addEventListener('change', applyName);
        nameIn.addEventListener('blur', applyName);
        row1.appendChild(nameIn);
        prop.appendChild(row1);

        /* 音频行（F-02） */
        prop.appendChild(el('div', 'wd-name', '绑定音频'));
        var auRow = el('div', 'cgm-row');
        var auName = el('input');
        auName.readOnly = true;
        auName.value = c.audioFile || '';
        auName.placeholder = '未绑定（选 mp3 或 wav）';
        var pickB = el('button', '', '选择音频');
        pickB.addEventListener('click', function () {
            var inp = document.createElement('input');
            inp.type = 'file'; inp.accept = '.mp3,.wav,audio/mpeg,audio/wav';
            inp.addEventListener('change', function () {
                var f = inp.files && inp.files[0];
                if (!f) return;
                if (!/\.(mp3|wav)$/i.test(f.name)) { toast('只支持 mp3 / wav', true); return; }
                if (f.size > 30 * 1048576) { toast('音频超过 30MB，请先压缩', true); return; }
                var rd = new FileReader();
                rd.onload = function () {
                    stopAudio();
                    dlog('audio bind: card=' + cardId + ' file=' + f.name + ' type=' + f.type + ' bytes=' + (rd.result ? rd.result.byteLength : 0));
                    /* v137：绑定写入同步抛错也必须提示，不能静默（v135 的 dlog 未定义就是在这里把绑定悄悄打断的） */
                    var pAu;
                    try { pAu = window.ASSETS.auPut(gid, cardId, rd.result, f.type, f.name); }
                    catch (e) { dlog('audio bind THROW: ' + (e && e.message || e)); toast('音频写入失败：' + (e && e.message || e), true); return; }
                    pAu.then(function () {
                        c.audioFile = f.name;
                        window.CCG.saveData(gid, data);
                        auName.value = f.name;
                        playB.disabled = false;
                        dlog('audio bind OK: card=' + cardId + ' file=' + f.name);
                        toast('已绑定 ' + f.name);
                    }, function (e) { dlog('audio bind ERR: ' + (e && e.message || e)); toast('音频写入失败：' + (e && e.message || e), true); });
                };
                rd.readAsArrayBuffer(f);
            });
            inp.click();
        });
        var clrB = el('button', '', '解除');
        clrB.addEventListener('click', function () {
            stopAudio();
            window.ASSETS.auDel(gid, cardId).then(function () {
                delete c.audioFile;
                window.CCG.saveData(gid, data);
                auName.value = '';
                playB.disabled = true;
                toast('已解除绑定');
            });
        });
        auRow.appendChild(auName); auRow.appendChild(pickB); auRow.appendChild(clrB);
        prop.appendChild(auRow);

        /* 试听行（F-03） */
        var playRow = el('div', 'cgm-row');
        var playB = el('button', '', '▶ 试听');
        playB.disabled = !c.audioFile;
        playB.style.flex = '1';
        var playState = false;
        playB.addEventListener('click', function () {
            if (playState) { stopAudio(); return; }   /* 再点=停止 */
            window.ASSETS.auGet(gid, cardId).then(function (rec) {
                if (!rec || !rec.bytes) { toast('音频数据缺失', true); return; }
                astAudio = new Audio(URL.createObjectURL(new Blob([rec.bytes], { type: rec.mime || 'audio/mpeg' })));
                astAudio.onended = function () { stopAudio(); };
                playState = true;
                playB.textContent = '⏹ 停止';
                astAudio.play().catch(function (e) {
                    toast('播放失败：' + (e && e.message || e), true);
                    stopAudio();
                });
            });
        });
        playRow.appendChild(playB);
        prop.appendChild(playRow);
        prop.appendChild(el('div', 'cgm-empty', '音频与图片一样存在本机；组导出 zip 时随 chars_full/ 目录带出（与 PC 语音替换链同目录同主名），导入自动认回。'));
    }

    window.__cardgroups = { open: open, openCardProps: openCardProps };
    /* v61f: headless DOM 测试入口（与 UI 无关，仅暴露 applyImport） */
    window.__cardgroupsTest = {
        importForTest: function (data, imgMap) { return applyImport(data, imgMap || {}, null, null); },
        mergeFulls: mergeFulls
    };
})();

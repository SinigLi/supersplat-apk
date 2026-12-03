/* 摸鱼台 v76 —— AV 公共小工具（F-03）
 *
 * 从 av-ui.js 抽出的共用件：日志、原生插件取用、DOM 小助手、格式化、toast。
 * 音频 / 视频两个 UI 模块都从这里取，**不各写一份**。
 *
 * 抽取原则：只搬不改。每个函数的实现与 av-ui.js 原版逐字一致，
 * 避免「顺手优化」引入行为差异——这类重构最容易死在无声的细节上。
 *
 * 用法：window.__avCommon.el(...)，或模块内 var CM = window.__avCommon;
 */
(function () {
    'use strict';

    /* ---------- 日志 ---------- */

    function dlog(msg) {
        try {
            var cap = window.Capacitor;
            var p = cap && cap.Plugins && cap.Plugins.DebugLog;
            if (p && p.append) {
                // v45f 修复：v45e 传了裸字符串，原生 call.getString("text") 拿到空 → 日志全是空行
                var r = p.append({ text: '[av] ' + msg });
                if (r && r.catch) r.catch(function (err) {
                    /* 2026-12-03：以前这里静默吞掉。日志写不进去本身就是排障信息，
                     * 至少在控制台留一句，不至于「日志怎么没了」无从查起。 */
                    try { console.warn('[dlog] 写入失败: ' + (err && (err.message || err.clone ? '' : err) || err)); } catch (e2) { }
                });
            } else {
                /* 没有 DebugLog 插件时也要留痕，避免整个日志系统形同虚设 */
                try { console.log('[av] ' + msg); } catch (e3) { }
            }
        } catch (e) { }
    }

    /* 会话启动摘要（2026-12-03 老板要求「日志完善一点」）。
     * 排障时最常缺的三件事：哪一版、什么设备、状态从哪来。
     * 每次冷启动写一次，和具体操作日志混在一起也好认。 */
    function dlogSession(extra) {
        try {
            var cap = window.Capacitor;
            var ver = (cap && cap.Plugins && cap.Plugins.App && cap.Plugins.App.getInfo) ? '' : '';
            var nav = window.navigator || {};
            var scr = window.screen || {};
            var dpr = window.devicePixelRatio || 1;
            var ua = String(nav.userAgent || '');
            /* UA 太长，只留能定型号的那几段 */
            var model = (ua.match(/Android[^;]*;\s*([^;)]+)/) || [])[1] || '';
            var android = (ua.match(/Android\s+([\d.]+)/) || [])[1] || '';
            var chrome = (ua.match(/Chrome\/([\d.]+)/) || [])[1] || '';
            var parts = [
                '===== 会话开始 =====',
                'ver=' + (window.__APP_VER || '?') + (ver ? (' app=' + ver) : ''),
                'device=' + (model || '?') + ' android=' + (android || '?') + ' webview=' + (chrome || '?'),
                'screen=' + (scr.width || 0) + 'x' + (scr.height || 0) + ' dpr=' + dpr,
                'lang=' + (nav.language || '?') + ' online=' + (nav.onLine !== false),
                'tz=' + (function () {
                    try { return Intl.DateTimeFormat().resolvedOptions().timeZone || '?'; } catch (e) { return '?'; }
                })()
            ];
            if (extra) parts.push('extra=' + extra);
            parts.push('===================');
            dlog(parts.join(' | '));
        } catch (e) {
            dlog('dlogSession failed: ' + (e && e.message || e));
        }
    }

    /* ---------- 原生插件 ---------- */

    function ms() {
        var cap = window.Capacitor;
        return (cap && cap.Plugins && cap.Plugins.MediaServer) || null;
    }

    function savePlug() {
        var cap = window.Capacitor;
        return (cap && cap.Plugins && cap.Plugins.SaveImage) || null;
    }

    /* ---------- DOM ---------- */

    function el(tag, cls, text) {
        var e = document.createElement(tag);
        if (cls) e.className = cls;
        if (text != null) e.textContent = text;
        return e;
    }

    /* ---------- 格式化 ---------- */

    function fmt2(n) { return (Math.round(n * 100) / 100).toFixed(2); }

    function fmtSize(b) {
        if (b >= 1048576) return (b / 1048576).toFixed(1) + 'MB';
        if (b >= 1024) return (b / 1024).toFixed(0) + 'KB';
        return b + 'B';
    }

    /* ---------- toast ----------
     * 复用 .pj-toast 单一节点；2.4s 自动消失。头像靠 CSS，不在这里管。 */
    var _toastTimer = null;

    function toast(msg) {
        dlog('TOAST ' + msg);   // v45f：所有弹窗提示都落日志（错过就查日志）
        var t = document.querySelector('.pj-toast');
        if (!t) { t = el('div', 'pj-toast'); document.body.appendChild(t); }
        t.textContent = msg;
        t.classList.add('show');
        clearTimeout(_toastTimer);
        _toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2400);
    }

    window.__avCommon = {
        dlog: dlog,
        dlogSession: dlogSession,
        ms: ms,
        savePlug: savePlug,
        el: el,
        fmt2: fmt2,
        fmtSize: fmtSize,
        toast: toast
    };
})();

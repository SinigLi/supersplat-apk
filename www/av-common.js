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
                if (r && r.catch) r.catch(function () { });
            }
        } catch (e) { }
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
        ms: ms,
        savePlug: savePlug,
        el: el,
        fmt2: fmt2,
        fmtSize: fmtSize,
        toast: toast
    };
})();

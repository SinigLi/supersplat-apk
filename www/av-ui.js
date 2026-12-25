/* 摸鱼台 v45i —— AV 工作台 UI 层（视频工程，样式表局部生效根治）
 *
 * v45i：10:35 老板截图——av.css 只剩零碎规则生效（顶栏跑中间、列表悬半空、空态字飘在视频上），
 *  根因是 WebView 对本地资源用了旧缓存样式表。三重防御：
 *  ① 结构布局全部内联写死（applyLayoutGuard，不再信样式表）
 *  ② 每次打开强制 fetch av.css 最新内容，内联 <style> 覆盖（refreshCriticalCss）
 *  ③ 渲染取证日志升级（top/side rect 也回报）
 * v45g：空态居中欢迎层/未关联 vs 授权失效文案。
 * v45f：dlog {text:} 形态修复 + toast/VIDEO-ERR 落日志。
 * v45h：内联样式兑底强制渲染 + 渲染取证日志。
 * v45c 布局：右侧竖排控制栏/刻度同层/时间右上角/安全区/工具行序/去全屏/大按钮。
 * 继承 v45b：强制横屏、帧数常显、±半帧红色移除态、r6 交互语义。
 */
(function () {
    'use strict';

    /* v45k：av.css 全量内嵌（WebView 本地缓存不可控，不再 link 外部样式表） */
    var AV_CSS = "/* 摸鱼台 v45c —— AV 工作台样式（真机反馈第二轮 · 老板 7 条布局决议）\n *\n *  1. ⏮⏯⏭ + ◀步进▶ → 右侧中间竖排控制栏 .av-rail（大按钮 .av-big）\n *  2. 标记刻度与进度条同层（.av-range-wrap 内绝对定位，按拇指半径内缩对齐）\n *  3. 时间/帧数 → 播放器右上角悬浮标签 .av-pos-top\n *  4. 系统栏/挖孔避让：JS 把原生 insets 写进 --av-safe-* 变量，页面四向消费\n *     （Android 15 edge-to-edge 下 env(safe-area-inset) 不可靠，见 MediaServer.getSafeArea）\n *  5. 工具行顺序 ⤴|✂|▦|fps（DOM 顺序即视觉顺序，CSS 只管样式）\n *  6. 单击视频切全屏已删（stage-hit/imm 相关样式全部移除）\n *  7. .av-big = v45b 按钮放大 50%\n *\n * 继承 v45b：悬浮层 0.25/blur4、按钮 0.38+文字投影、av-danger 红「移除」态、\n * 强制横屏（JS 层，CSS 竖屏规则仅桌面调试兜底）。\n * v45d 热修：安全区由 .av-page padding 统一承担，内层元素不再重复消费\n *      （23:18 截图：原生物理 px 未换算 + 旋转过渡期脏值 → 整页被撑出大黑边）\n */\n */\n\n/* ===== 页面骨架（#4 安全区四向消费） ===== */\n.av-page {\n    --av-safe-top: 0px;\n    --av-safe-right: 0px;\n    --av-safe-bottom: 0px;\n    --av-safe-left: 0px;\n\n    display: none;\n    position: fixed;\n    top:0;right:0;bottom:0;left:0;\n    z-index: 1550;   /* 盖过工程页 1500，低于对话框 1600/toast 1700 */\n    background: #141414;\n    flex-direction: column;\n    padding-top: var(--av-safe-top);\n    padding-right: var(--av-safe-right);\n    padding-bottom: var(--av-safe-bottom);\n    padding-left: var(--av-safe-left);\n}\n.av-page.open { display: flex; }\n\n/* ===== 顶栏 ===== */\n.av-top {\n    display: flex;\n    align-items: center;\n    gap: 8px;\n    padding: 6px 10px;\n    background: #1d1d1f;\n    border-bottom: 1px solid #333;\n    min-height: 44px;\n    flex: 0 0 auto;\n}\n.av-top-title {\n    flex: 1;\n    color: #ddd;\n    font-size: 13px;\n    white-space: nowrap;\n    overflow: hidden;\n    text-overflow: ellipsis;\n}\n.av-top-btn {\n    background: #2a2a2e;\n    color: #ddd;\n    border: 1px solid #3a3a3e;\n    border-radius: 8px;\n    padding: 6px 12px;\n    font-size: 13px;\n}\n.av-top-btn.av-primary {\n    background: rgba(48, 98, 158, 0.9);\n    border-color: #3d6ea8;\n    color: #fff;\n}\n\n/* ===== 主体 ===== */\n.av-body {\n    flex: 1;\n    display: flex;\n    min-height: 0;\n    position: relative;\n}\n\n/* 左列表 30% */\n.av-side {\n    width: 30%;\n    min-width: 190px;\n    max-width: 340px;\n    background: #181820;\n    border-right: 1px solid #2c2c34;\n    display: flex;\n    flex-direction: column;\n    transition: margin-left 0.18s ease;\n}\n.av-side-head {\n    display: flex;\n    gap: 6px;\n    padding: 8px;\n    border-bottom: 1px solid #2c2c34;\n}\n.av-side-load {\n    flex: 1;\n    background: #26262e;\n    color: #ddd;\n    border: 1px solid #3a3a44;\n    border-radius: 8px;\n    padding: 7px 10px;\n    font-size: 13px;\n}\n.av-list { flex: 1; overflow-y: auto; padding: 6px; }\n.av-item {\n    display: flex;\n    align-items: center;\n    gap: 8px;\n    padding: 8px;\n    border-radius: 8px;\n    cursor: pointer;\n    margin-bottom: 2px;\n}\n.av-item.on { background: rgba(48, 98, 158, 0.35); }\n.av-item-no {\n    min-width: 34px;\n    text-align: center;\n    color: #9fb6d8;\n    font-size: 12px;\n    font-weight: 600;\n    background: rgba(60, 90, 140, 0.25);\n    border-radius: 6px;\n    padding: 3px 4px;\n}\n.av-item-info { flex: 1; min-width: 0; }\n/* v45o：文件名横向滚动看全名（老板 21:31），滚动条隐藏 */\n.av-item-name {\n    color: #ddd;\n    font-size: 12px;\n    /* v122：中文标题优先显示，超长省略号截断（老板 12-11 09:36 需求1） */\n    white-space: nowrap;\n    overflow: hidden;\n    text-overflow: ellipsis;\n}\n.av-item-name::-webkit-scrollbar { display: none; }\n.av-item-sub { color: #777; font-size: 10px; margin-top: 2px; }\n.av-item-badge {\n    color: #ffd37a;\n    font-size: 11px;\n    background: rgba(180, 130, 40, 0.3);\n    border-radius: 5px;\n    padding: 2px 5px;\n}\n.av-item-badge.av-b-split { color: #9be29b; background: rgba(50, 140, 70, 0.3); }\n\n/* ===== 右播放区 ===== */\n.av-main {\n    flex: 1;\n    position: relative;\n    min-width: 0;\n    background: #000;\n    overflow: hidden;\n}\n.av-video {\n    position: absolute;\n    top:0;right:0;bottom:0;left:0;\n    width: 100%;\n    height: 100%;\n    object-fit: contain;\n    background: #000;\n}\n.av-audio {\n    position: absolute;\n    left: 0;\n    right: 0;\n    top: 0;\n    bottom: 56px;   /* v46c：给底部播放条留出完整空间，不再重叠压条 */\n    width: 100%;\n    height: auto;\n    display: none;\n    background: #ffffff;\n}\n.av-empty {\n    position: absolute;\n    top:0;right:0;bottom:0;left:0;\n    display: none;\n    flex-direction: column;\n    align-items: center;\n    justify-content: center;\n    gap: 14px;\n    color: #666;\n    font-size: 14px;\n    white-space: pre-line;\n    text-align: center;\n    pointer-events: auto;\n}\n.av-empty .av-empty-t { color: #aab4c4; font-size: 16px; font-weight: 600; pointer-events: none; }\n.av-empty .av-empty-s { color: #66707f; font-size: 12px; pointer-events: none; }\n.av-empty-btn {\n    background: rgba(48, 98, 158, 0.9);\n    color: #fff;\n    border: 1px solid #3d6ea8;\n    border-radius: 12px;\n    padding: 14px 26px;\n    font-size: 16px;\n}\n\n/* ===== #1 右侧中间竖排控制栏（⏮⏯⏭ / ◀步进▶） ===== */\n/* v46c：去掉大面积毛玻璃底板（真机挡住时频图），按钮自身半透明即可 */\n.av-rail {\n    position: absolute;\n    right: 12px;    /* v45d：安全区由 .av-page padding 统一承担 */\n    top: 50%;\n    transform: translateY(-50%);\n    z-index: 10;\n    display: flex;\n    flex-direction: column;\n    align-items: center;\n    gap: 8px;\n    padding: 0;\n    background: transparent;\n}\n.av-rail-row {\n    display: flex;\n    align-items: center;\n    gap: 8px;\n}\n\n/* ===== 通用按钮（v46c 低不透明度，不遮图） ===== */\n.av-ovl-btn {\n    background: rgba(20, 26, 40, 0.28);\n    color: #f2f2f5;\n    border: 1px solid rgba(255, 255, 255, 0.16);\n    border-radius: 9px;\n    padding: 8px 11px;\n    font-size: 12px;\n    text-shadow: 0 1px 2px rgba(0, 0, 0, 0.9);\n    white-space: nowrap;\n}\n.av-ovl-btn:active { background: rgba(70, 70, 80, 0.55); }\n.av-ovl-btn.av-sq { padding: 8px 10px; min-width: 36px; }\n.av-ovl-btn.av-accent { color: #9be29b; }\n.av-ovl-btn.av-multi { color: #b48cff; }\n/* 游标命中已有标记 → 红「移除」态 */\n.av-ovl-btn.av-danger {\n    color: #ff7d7d;\n    border-color: rgba(220, 80, 80, 0.55);\n    background: rgba(120, 40, 40, 0.45);\n}\n/* #7 播放/上下集/步进放大 50%（v45b 基准 12px/8x11 → 18px/12x16） */\n.av-ovl-btn.av-big {\n    font-size: 18px;\n    padding: 12px 15px;\n    min-width: 52px;\n}\n.av-ovl-btn.av-big.av-play { min-width: 62px; }\n\n.av-ovl-input {\n    width: 52px;\n    background: rgba(20, 26, 40, 0.28);\n    color: #fff;\n    border: 1px solid rgba(255, 255, 255, 0.16);\n    border-radius: 8px;\n    padding: 6px 6px;\n    font-size: 12px;\n    text-align: center;\n    text-shadow: 0 1px 2px rgba(0, 0, 0, 0.9);\n}\n.av-ovl-input.av-step { width: 56px; font-size: 13px; padding: 8px 6px; }\n.av-ovl-input.av-fps { width: 44px; }\n.av-ovl-fps {\n    display: flex;\n    align-items: center;\n    gap: 4px;\n    color: #aaa;\n    font-size: 11px;\n    text-shadow: 0 1px 2px rgba(0, 0, 0, 0.85);\n}\n\n/* ===== #5 工具行（⤴|✂|▦|fps，悬浮底部居中） ===== */\n/* v45l：工具行 = 进度条上方左下角横排（并入前段 | 分割点 | 多帧点；fps 已移右上角信息条） */\n.av-ovl {\n    position: absolute;\n    left: 16px;\n    bottom: 58px;\n    z-index: 10;\n    display: flex;\n    flex-direction: row;\n    align-items: center;\n    gap: 8px;\n    padding: 3px 5px;\n    border-radius: 10px;\n    background: rgba(16, 18, 24, 0.14);\n}\n\n\n/* ===== #3 时间/帧数悬浮右上角 ===== */\n/* v45l：右上角信息条 = 帧/时间 + fps 芯片（点芯片改 fps） */\n.av-pos-top {\n    position: absolute;\n    top: 10px;\n    right: 12px;\n    z-index: 12;\n    display: flex;\n    align-items: center;\n    gap: 8px;\n    padding: 4px 8px;\n    border-radius: 8px;\n    background: rgba(16, 18, 24, 0.18);\n    color: #eee;\n    font-size: 12px;\n    pointer-events: auto;\n}\n.av-fps-chip {\n    padding: 2px 7px;\n    border-radius: 6px;\n    background: rgba(72, 118, 168, 0.35);\n    border: 1px solid rgba(110, 160, 215, 0.4);\n    color: #bcd6f5;\n    font-size: 12px;\n}\n.av-fps-chip:active { background: rgba(72, 118, 168, 0.6); }\n.av-fps-input {\n    width: 52px;\n    font-size: 12px;\n    padding: 2px 6px;\n    border-radius: 6px;\n    border: 1px solid #3a5a80;\n    background: #101014;\n    color: #eee;\n}\n.av-fps-hint { color: #8a8a92; font-size: 11px; }\n.av-fps-native {\n    font-size: 11px;\n    padding: 2px 7px;\n    border-radius: 6px;\n    border: 1px solid #3d6ea8;\n    background: #22405e;\n    color: #dcebff;\n}\n\n\n/* ===== v46c：音频模式（白底）下的深色文字适配 =====\n * 时频图是纯白底，原本为黑底视频设计的浅色文字/半透明底板全部失效，\n * 这里统一改成深色字 + 极淡底板，既不遮图又能读。\n */\n.av-audio-mode .av-pos-top {\n    background: rgba(255, 255, 255, 0.58);\n    color: #1c1c22;\n    border: 1px solid rgba(0, 0, 0, 0.1);\n}\n.av-audio-mode .av-fps-chip {\n    background: rgba(46, 134, 193, 0.16);\n    border-color: rgba(46, 134, 193, 0.45);\n    color: #14507a;\n}\n.av-audio-mode .av-ovl {\n    background: rgba(255, 255, 255, 0.3);\n}\n.av-audio-mode .av-ovl-btn {\n    background: rgba(255, 255, 255, 0.74);\n    color: #1c1c22;\n    border: 1px solid rgba(0, 0, 0, 0.14);\n    text-shadow: 0 1px 1px rgba(255, 255, 255, 0.7);\n}\n/* 右侧大按钮（⏮⏯⏭）：白底上再透一点，不把频谱整块遮掉 */\n.av-audio-mode .av-ovl-btn.av-big {\n    background: rgba(255, 255, 255, 0.70);\n    border: 1px solid rgba(0, 0, 0, 0.16);\n}\n.av-audio-mode .av-ovl-btn.av-accent { color: #167c3c; }\n.av-audio-mode .av-ovl-btn.av-multi { color: #6633cc; }\n.av-audio-mode .av-ovl-btn.av-danger {\n    color: #b32020;\n    background: rgba(255, 235, 235, 0.92);\n    border-color: rgba(200, 60, 60, 0.5);\n}\n.av-audio-mode .av-ovl-input {\n    background: rgba(255, 255, 255, 0.62);\n    color: #1c1c22;\n    border: 1px solid rgba(0, 0, 0, 0.16);\n    text-shadow: none;\n}\n.av-audio-mode .av-tl-wrap {\n    background: rgba(255, 255, 255, 0.42);\n    border: 1px solid rgba(0, 0, 0, 0.1);\n}\n.av-audio-mode .av-tl-range::-webkit-slider-runnable-track {\n    background: rgba(0, 0, 0, 0.18);\n}\n.av-audio-mode .av-tl-range::-webkit-slider-thumb {\n    background: #3a3a44;\n    box-shadow: 0 1px 4px rgba(0, 0, 0, 0.4);\n}\n\n/* ===== v122：分段帧数标记条（进度条上方常显） ===== */\n.av-seg-mark {\n    position: absolute;\n    left: 16px;\n    right: 16px;\n    bottom: 56px;   /* 贴播放条上沿 */\n    z-index: 9;\n    color: #9fd2ff;\n    font-size: 11px;\n    font-weight: 600;\n    text-shadow: 0 1px 2px rgba(0, 0, 0, 0.9);\n    pointer-events: none;\n    letter-spacing: 0.4px;\n}\n\n/* ===== v123：对话框遮罩（v122 缺失导致面板 0 尺寸不可点） ===== */\n.av-mask {\n    position: fixed;\n    top: 0; right: 0; bottom: 0; left: 0;\n    z-index: 1690;   /* 低于 toast 1700，高于 av-page 1550 */\n    background: rgba(0, 0, 0, 0.45);\n    display: flex;\n    align-items: center;\n    justify-content: center;\n}\n\n/* ===== v122：导出设置面板 ===== */\n.av-cfg-dlg {\n\n    width: min(86vw, 420px);\n    max-height: 70vh;\n    overflow-y: auto;\n    background: #1d222c;\n    border: 1px solid #3a4252;\n    border-radius: 14px;\n    padding: 16px;\n    z-index: 10;\n}\n.av-cfg-title { color: #e6eef9; font-size: 15px; font-weight: 700; margin-bottom: 12px; }\n.av-cfg-row { display: flex; align-items: center; gap: 10px; margin-bottom: 10px; }\n.av-cfg-lab { flex: 0 0 auto; color: #a8b4c8; font-size: 12px; min-width: 88px; }\n.av-cfg-input {\n    flex: 1;\n    background: #12151c;\n    color: #e6eef9;\n    border: 1px solid #3a4252;\n    border-radius: 8px;\n    padding: 8px 10px;\n    font-size: 13px;\n}\n.av-cfg-note { color: #77839a; font-size: 11px; line-height: 1.5; margin: 8px 0 12px; }\n.av-cfg-btns { display: flex; gap: 10px; justify-content: flex-end; }\n.av-cfg-ok {\n    background: rgba(48, 98, 158, 0.9); color: #fff;\n    border: 1px solid #3d6ea8; border-radius: 9px; padding: 8px 18px; font-size: 13px;\n}\n.av-cfg-cancel {\n    background: #2a2a2e; color: #ccc;\n    border: 1px solid #3a3a3e; border-radius: 9px; padding: 8px 18px; font-size: 13px;\n}\n\n/* ===== #2 播放条：刻度与进度条同层 ===== */\n.av-tl-wrap {\n    position: absolute;\n    left: 16px;     /* v45d：内层不重复消费安全区 */\n    right: 16px;\n    bottom: 10px;\n    height: 40px;\n    z-index: 8;\n    background: rgba(16, 18, 24, 0.16);\n    border: 1px solid rgba(255, 255, 255, 0.1);\n    border-radius: 12px;\n}\n/* 刻度容器与 range 轨道对齐：内缩半个拇指宽（thumb 20px → 10px） */\n.av-range-wrap {\n    position: relative;\n    width: 100%;\n    height: 100%;\n}\n.av-tl-ticks {\n    position: absolute;\n    left: 10px;\n    right: 10px;\n    top: 8px;\n    bottom: 8px;\n    pointer-events: none;\n}\n.av-tick {\n    position: absolute;\n    top: 0;\n    width: 3px;\n    height: 100%;\n    border-radius: 2px;\n    transform: translateX(-1.5px);\n}\n.av-tick-split { background: #6fdc8c; }\n.av-tick-multi { background: #b48cff; width: 5px; }\n.av-tl-range {\n    position: absolute;\n    top:0;right:0;bottom:0;left:0;\n    width: 100%;\n    height: 100%;\n    -webkit-appearance: none;\n    background: transparent;\n    margin: 0;\n}\n.av-tl-range::-webkit-slider-runnable-track {\n    height: 5px;\n    background: rgba(255, 255, 255, 0.22);\n    border-radius: 3px;\n}\n.av-tl-range::-webkit-slider-thumb {\n    -webkit-appearance: none;\n    width: 20px;\n    height: 20px;\n    margin-top: -8px;\n    border-radius: 50%;\n    background: #e8e8ec;\n    box-shadow: 0 1px 4px rgba(0, 0, 0, 0.6);\n}\n\n/* ===== 竖屏兜底（真机强制横屏后不会走到；桌面调试用） ===== */\n@media (max-width: 699px) {\n    .av-side {\n        position: absolute;\n        left: 0;\n        top: 44px;\n        bottom: 0;\n        z-index: 30;\n        width: 62%;\n        max-width: 320px;\n        box-shadow: 4px 0 24px rgba(0, 0, 0, 0.5);\n    }\n    .av-rail { right: 8px; }\n}\n\n/* ===== v45m：列表首帧缩略图 ===== */\n.av-thumb {\n    width: 96px;\n    height: 54px;\n    margin-top: 4px;\n    border-radius: 6px;\n    background: #101016;\n    border: 1px solid #2c2c34;\n    overflow: hidden;\n    display: flex;\n    align-items: center;\n    justify-content: center;\n}\n.av-thumb-ph { color: #4a4a55; font-size: 20px; }\n.av-thumb-img { width: 100%; height: 100%; object-fit: cover; display: block; }\n\n/* F-19 → 外部重建检测提示条（只提示，不阻断操作） */\n.av-rebuild-warn {\n    position: absolute; left: 12px; right: 12px; top: 56px;\n    z-index: 1650;\n    background: rgba(120, 72, 18, 0.94);\n    color: #ffe9c4;\n    border: 1px solid #8a5a1f;\n    border-radius: 10px;\n    padding: 10px 14px;\n    font-size: 13px;\n    line-height: 1.5;\n    box-shadow: 0 6px 18px rgba(0,0,0,0.45);\n}\n.av-rebuild-tip {\n    position: absolute; left: 12px; right: 12px; bottom: 10px;\n    z-index: 1650;\n    background: rgba(60, 20, 20, 0.92);\n    color: #ffc9c9;\n    border: 1px solid #7a3030;\n    border-radius: 8px;\n    padding: 7px 12px;\n    font-size: 12px;\n}\n";


    var L = window.__avLogic;
    var CM = window.__avCommon;   // F-03：公共小工具（av-common.js）
    var CC = window.__charcards;
    if (!L) { console.error('[av] __avLogic 未加载'); return; }

    /* ---------- v45e 排障埋点（老板 07:21 反馈：点视频工程只横屏不出界面；
     * 桌面探针全绿但真机静默失败 → 错误不能再用 console 吞掉，全部进 DebugLog） ---------- */

    /* F-03：实现已移到 av-common.js，这里只做转发，保持本文所有调用点不变 */
    function dlog(msg) { return CM.dlog(msg); }

    /* v47：把原生定位统计打到日志里（判断真机是否还在走 skip 慢路径）
     * MediaServerPlugin.stats() 返回 ranges/lseek/skipFallback/seekMsAvg/seekMsMax。
     * lseek 占比高 = 已走快路径；skipFallback 有值 = 该 provider 不支持定位，仍在慢路径。 */
    function logMediaStats(tag) {
        try {
            var p = ms();
            if (!p || !p.stats) return;
            var r = p.stats();
            if (r && r.then) {
                r.then(function (s) {
                    if (!s) return;
                    dlog('MEDIA-STATS[' + tag + '] ranges=' + s.ranges + ' lseek=' + s.lseek +
                        ' skipFallback=' + s.skipFallback + ' avg=' + s.seekMsAvg + 'ms max=' + s.seekMsMax + 'ms');
                }).catch(function () { });
            }
        } catch (e) { }
    }

    // 全局网：任何未捕获错误/拒绝都落日志（真机上不再有静默失败）
    window.addEventListener('error', function (e) {
        dlog('JS-ERR ' + (e.message || '') + ' @' + String(e.filename || '').split('/').pop() + ':' + (e.lineno || '?'));
    });
    window.addEventListener('unhandledrejection', function (e) {
        var r = e && e.reason;
        dlog('REJ ' + (r && (r.message || r) || ''));
    });

    /* F-03：转发到 av-common.js */
    function ms() { return CM.ms(); }
    function savePlug() { return CM.savePlug(); }

    var S = {
        project: null,
        meta: null,
        marks: null,
        files: [],
        cur: -1,
        serverPort: 0,
        fps: null,
        fpsSampling: false,
        vfcSamples: [],
        vfcT0: 0,
        built: false,
        /* v68：10bit 素材闸门。
         * 老板那批 94 个片段全部 H.264 High 10 / yuv420p10le，Android 硬件 AVC
         * 解码器只保证 8bit 的 Baseline/Main/High，MediaCodec 直接拒 →
         * <video> 报 MEDIA_ERR_SRC_NOT_SUPPORTED(4)，42KB / 1 秒的片段也放不出来。
         * 探测到就立刻停手：不再反复加载、不再给 94 个文件排缩略图。 */
        codec: {},                // name -> { decodable, profileName, bitDepth, w, h }
        codecBlocked: false,      // 当前片段不可解
        transcodeBusy: false,
        rebuildUnknown: false     // F-19：当前指纹不可用 → 判定不了（侧栏弱提示）
    };

    function effFps() { return S.fps || 25; }

    /* F-03：转发到 av-common.js */
    function el(tag, cls, text) { return CM.el(tag, cls, text); }
    /* F-03：转发到 av-common.js */
    function fmt2(n) { return CM.fmt2(n); }

    /* v94：区间表键必须只有一种写法。
     * 曾经写入是 '0.000'（字符串）、读取是 0（数字），对象键一转换就永远对不上，
     * 结果「绑了角色却显示未打标」。统一走这里，别再在别处自己拼。 */
    function rangeKey(v) { return Number(Number(v || 0).toFixed(3)).toFixed(3); }
    function fmtSize(b) { return CM.fmtSize(b); }

    var page, topEl, bodyEl, sideEl, listEl, mainEl, videoEl,
        ovlEl, btnSplit, btnMerge, btnMulti, btnChar, stepVal, fpsBox,
        tlWrap, posEl, tlRange, ticksEl, btnPlay, btnPrev, btnNext,
        railEl, audioCv, emptyHint, emptyTitle, emptySub, rebuildHintEl,
        segMarkEl,   /* v122 需求2：分段帧数常显标记（严格模式下必须先声明，否则赋值抛 ReferenceError） */
        fpsEditing = false;

    /* F-03：转发到 av-common.js（toastTimer 一并移交） */
    function toast(msg) { return CM.toast(msg); }

    /* ---------- 横屏（v45b） + 安全区（v45c #4） ---------- */

    function lockLandscape() {
        var p = ms();
        if (p && p.lockLandscape) { p.lockLandscape({ on: true }).catch(function () { }); return; }
        try {
            if (screen.orientation && screen.orientation.lock) {
                var r = screen.orientation.lock('landscape');
                if (r && r.catch) r.catch(function () { });
            }
        } catch (e) { }
    }
    function unlockOrientation() {
        var p = ms();
        if (p && p.lockLandscape) { p.lockLandscape({ on: false }).catch(function () { }); return; }
        try {
            if (screen.orientation && screen.orientation.unlock) screen.orientation.unlock();
        } catch (e) { }
    }
    /* #4：系统栏/挖孔 insets → CSS 变量（Android 15 edge-to-edge 下 env() 不可靠）
     * v45d 真机修复（老板截图：整页被撑出大黑边）:
     *  a) 原生返回物理 px，必须 ÷ devicePixelRatio 换算成 CSS px（v45c 直接当 CSS px 用 → 放大 2~3 倍）
     *  b) 旋转过渡期读到旧方向脏值（v45c 截图顶带 ≈460 物理px = 竖屏状态栏值）→ 超过 SAFE_MAX 视为脏值归零
     *  c) 旋转稳定后延迟重读 3 次 + resize/orientationchange 重读，自愈
     */
    var SAFE_MAX = 48;   // CSS px：真实状态栏/挖孔/导航条不会超过它

    function applySafeArea() {
        var p = ms();
        if (!p || !p.getSafeArea) return;
        var read = function () {
            p.getSafeArea().then(function (r) {
                if (!r) return;
                var dpr = window.devicePixelRatio || 1;
                var cvt = function (v) {
                    v = (v || 0) / dpr;
                    if (v < 0 || v > SAFE_MAX) v = 0;   // 脏值一律归零（宁可靠边不撑破）
                    return Math.round(v);
                };
                page.style.setProperty('--av-safe-top', cvt(r.top) + 'px');
                page.style.setProperty('--av-safe-right', cvt(r.right) + 'px');
                page.style.setProperty('--av-safe-left', cvt(r.left) + 'px');
                page.style.setProperty('--av-safe-bottom', cvt(r.bottom) + 'px');
                // v45i：样式表可能被 WebView 旧缓存污染 → 避让 padding 直接内联，不依赖样式表消费变量
                page.style.paddingTop = cvt(r.top) + 'px';
                page.style.paddingRight = cvt(r.right) + 'px';
                page.style.paddingLeft = cvt(r.left) + 'px';
                page.style.paddingBottom = cvt(r.bottom) + 'px';
            }).catch(function () { });
        };
        read();
        [400, 1000, 2000].forEach(function (t) { setTimeout(read, t); });
    }

    /* v45l：结构布局内联兜底 v3（v45k 骨架真机已正常；本版：工具行=进度条上方左下角横排，
 * fps 不再独立浮层，统一进右上角信息条 posEl） */
    function applyLayoutGuard() {
        if (!page || !topEl || !bodyEl) return;
        var pg = page.style;
        pg.position = 'fixed'; pg.top = '0'; pg.right = '0'; pg.bottom = '0'; pg.left = '0';
        pg.zIndex = '1550'; pg.display = 'flex'; pg.flexDirection = 'column'; pg.background = '#141414';
        var tt = topEl.style;
        tt.display = 'flex'; tt.alignItems = 'center'; tt.gap = '8px'; tt.padding = '6px 10px';
        tt.background = '#1d1d1f'; tt.borderBottom = '1px solid #333'; tt.minHeight = '44px';
        tt.flex = '0 0 auto'; tt.position = 'relative'; tt.zIndex = '2'; tt.boxSizing = 'border-box'; tt.width = '100%';
        var t1 = topEl.querySelector('.av-top-title');
        if (t1) {
            t1.style.flex = '1'; t1.style.minWidth = '0'; t1.style.color = '#ddd'; t1.style.fontSize = '13px';
            t1.style.whiteSpace = 'nowrap'; t1.style.overflow = 'hidden'; t1.style.textOverflow = 'ellipsis';
        }
        var bs = bodyEl.style;
        bs.flex = '1'; bs.display = 'flex'; bs.flexDirection = 'row'; bs.minHeight = '0'; bs.position = 'relative'; bs.width = '100%';
        var ss = sideEl.style;
        ss.width = '30%'; ss.minWidth = '190px'; ss.maxWidth = '340px'; ss.flex = '0 0 auto';
        ss.background = '#181820'; ss.borderRight = '1px solid #2c2c34';
        ss.display = 'flex'; ss.flexDirection = 'column'; ss.position = 'relative'; ss.overflow = 'hidden';
        var ms = mainEl.style;
        ms.flex = '1'; ms.position = 'relative'; ms.minWidth = '0'; ms.background = '#000'; ms.overflow = 'hidden';
        var vs = videoEl.style;
        vs.position = 'absolute'; vs.top = '0'; vs.left = '0'; vs.width = '100%'; vs.height = '100%';
        vs.objectFit = 'contain'; vs.background = '#000';
        var es = emptyHint.style;
        es.position = 'absolute'; es.top = '0'; es.right = '0'; es.bottom = '0'; es.left = '0';
        es.flexDirection = 'column'; es.alignItems = 'center'; es.justifyContent = 'center'; es.gap = '14px';
        var rs = railEl.style;
        rs.position = 'absolute'; rs.right = '12px'; rs.top = '50%';
        rs.transform = 'translateY(-50%)'; rs.zIndex = '10';
        rs.display = 'flex'; rs.flexDirection = 'column'; rs.alignItems = 'center'; rs.gap = '8px';
        rs.padding = '0'; rs.background = 'transparent';
        var os = ovlEl.style;
        os.position = 'absolute'; os.left = '16px'; os.bottom = '58px';
        os.zIndex = '10'; os.display = 'flex'; os.flexDirection = 'row'; os.alignItems = 'center'; os.gap = '8px'; os.padding = '3px 5px';
        os.background = 'rgba(16,18,24,0.14)'; os.borderRadius = '10px';
        var ts = tlWrap.style;
        ts.position = 'absolute'; ts.left = '16px'; ts.right = '16px'; ts.bottom = '10px'; ts.height = '40px'; ts.zIndex = '8';
        var ps = posEl.style;
        ps.position = 'absolute'; ps.top = '10px'; ps.right = '12px'; ps.zIndex = '12';
        ps.display = 'flex'; ps.alignItems = 'center'; ps.gap = '8px';
        ps.fontSize = '12px';   // v46c：颜色交给 applyStageMode（音频白底需深色）
    }

    /* v45k：av.css 内嵌注入——不再依赖外部样式表加载（WebView 缓存不可控），
     * 每次打开工作台同步注入全量样式；APK 换版必然带最新样式。 */

/* v53 角色打标：工具行按钮 + 卡对话框 + 列表徽标 */
var AV_CSS_V53 = [
'/* ===== v53 角色打标 ===== */',
'.av-charbtn { background: rgba(88, 60, 140, 0.45); border-color: rgba(150, 110, 220, 0.4); }',
'.av-charbtn.on { background: rgba(120, 80, 200, 0.55); }',
'.av-b-char { background: rgba(120, 80, 200, 0.5); }',
'.av-chardlg { position: fixed; top:0;right:0;bottom:0;left:0; z-index: 1700; display: none; }',
'.av-chardlg.open { display: block; }',
'.av-chardlg-mask { position: absolute; top:0;right:0;bottom:0;left:0; background: rgba(0,0,0,0.55); }',
'.av-chardlg-card { position: absolute; left: 50%; top: 50%; transform: translate(-50%,-50%);',
'  width: min(92vw, 420px); max-height: 82vh; overflow-y: auto; background: #1d1d1f;',
'  border: 1px solid #3a3a3d; border-radius: 14px; padding: 14px 16px; color: #e6eef9; }',
'.av-chardlg-title { font-size: 16px; font-weight: 700; margin-bottom: 8px; }',
'.av-chardlg-sec { font-size: 12px; color: #8fa3bd; margin: 10px 0 4px; }',
'.av-chardlg-list { display: flex; flex-direction: column; gap: 4px; }',
'.av-chardlg-item { display: flex; align-items: center; justify-content: space-between;',
'  padding: 5px 9px; background: rgba(255,255,255,0.05); border-radius: 8px; font-size: 13px; }',
'.av-chardlg-empty { color: #5f6b79; font-size: 12px; padding: 4px 8px; }',
'.av-chardlg-del { border: none; background: rgba(200,70,70,0.25); color: #ff9c9c;',
'  border-radius: 6px; padding: 2px 8px; font-size: 12px; }',
'.av-chardlg-row { display: flex; gap: 6px; margin-top: 6px; }',
'.av-chardlg-in { flex: 1; background: rgba(255,255,255,0.07); border: 1px solid #3a3a3d;',
'  border-radius: 8px; padding: 7px 9px; color: #e6eef9; font-size: 13px; }',
'.av-chardlg-btn { border: none; background: rgba(60, 90, 140, 0.5); color: #e6eef9;',
'  border-radius: 8px; padding: 7px 12px; font-size: 13px; }',
'.av-chardlg-foot { display: flex; gap: 8px; margin-top: 14px; flex-wrap: wrap; }',
'.av-tick-char { background: #ff9ce0; width: 5px; }',
        '/* v124：分段点（每 分段-续接 帧的分割位） */',
        '.av-tick-seg { background: #ffb04d; width: 4px; border-radius: 2px; box-shadow: 0 0 4px rgba(255,176,77,0.8); }',
        '/* v152：分段点下移到轨道下半段，不再压住拆分点/多帧点（老板 12-20） */',
        '.av-tick-seg { height: 45%; top: 55%; }',
'.av-char-chip { background: rgba(120, 80, 200, 0.5); border-color: rgba(160, 120, 230, 0.5); color: #e6dcff; cursor: pointer; }'
].join('\n');

    function embedAvCss() {
        try {
            [].slice.call(document.querySelectorAll('link[rel="stylesheet"][href*="av.css"]')).forEach(function (l) { l.parentNode.removeChild(l); });
        } catch (e) { }
        var st = document.getElementById('avCssEmbed');
        if (!st) {
            st = document.createElement('style');
            st.id = 'avCssEmbed';
            document.head.appendChild(st);
        }
        if (st.textContent !== AV_CSS + AV_CSS_V53) {
            st.textContent = AV_CSS + AV_CSS_V53;
            dlog('av.css embedded ' + AV_CSS.length + 'B');
        }
    }

    /* ---------- v45l：右上角信息条 + fps 原生化 ---------- */

    function trim1(v) {
        /* v151：帧率保留 3 位小数——23.976 以前被舍成 23.98，老板误以为识别错了；
         * 25/29.97 这类整值显示不受影响 */
        var s = (Math.round(v * 1000) / 1000).toFixed(3);
        return s.replace(/\.?0+$/, '');
    }

    function mkPosMain(t, d) {
        var sp = document.createElement('span');
        sp.textContent = '帧 ' + (L.frameAt(t, effFps()) + 1) + ' · ' + fmt2(t) + 's / ' +
            (isFinite(d) && d > 0 ? fmt2(d) : '0.00') + 's';
        return sp;
    }

    function mkFpsChip() {
        var chip = document.createElement('span');
        chip.className = 'av-fps-chip';
        var src = S.meta.fpsSource === 'native' ? '·原生'
            : (S.meta.fpsSource === 'manual' ? '·手填'
            : (S.meta.fpsSource === 'auto' ? '·估' : ''));
        chip.textContent = trim1(effFps()) + 'fps' + src;
        return chip;
    }

    /* v45w：页面内视频捕获——隐藏 <video> 走本地 Range 服务（与主播放同一条解码栈），
     * seek 到 0.4s 后 canvas 截 192px 帧。并发 1、10s 总超时、失败静默留占位。 */
    function videoThumbPump() {
        if (videoThumbBusy || !videoThumbQueue.length) return;
        if (S.serverPort <= 0) { videoThumbQueue.length = 0; return; }
        videoThumbBusy = true;
        var job = videoThumbQueue.shift();
        var v = document.createElement('video');
        var done = false;
        var timer = setTimeout(function () { finish(null, 'capture timeout'); }, 10000);
        function finish(jpeg, err) {
            if (done) return;
            done = true;
            clearTimeout(timer);
            videoThumbBusy = false;
            try { v.pause(); v.removeAttribute('src'); v.load(); } catch (e) { }
            if (jpeg) {
                thumbCache[job.name] = jpeg;   // v45x：先入缓存，下次打开秒出
                thumbOkCount++;
                thumbPaint(job.name, jpeg);    // v48c：铺到所有活着的容器（列表可能已重建）
            } else {
                thumbFailCount++;
                thumbFailCache[job.name] = 'video capture: ' + (err || 'unknown');
                if (!thumbFailSample) thumbFailSample = job.name + '(video capture fail)';
                dlog('THUMB-CAP-FAIL ' + job.name + ' reason=' + (err || 'unknown'));
            }
            if (!thumbJobs.length && !thumbLive && !videoThumbQueue.length) thumbSummary();
            setTimeout(videoThumbPump, 60);
        }
        try {
            v.muted = true;
            v.playsInline = true;
            v.preload = 'auto';
            /* v48 / ISS-001 缺陷A：视频来自 127.0.0.1:<port>，页面来自 Capacitor 源 —— 跨源。
             * 不声明 crossOrigin 时 drawImage 会污染 canvas，随后 toDataURL 抛 SecurityError，
             * 被 catch 吞成 'canvas err'，表现为「捕获也失败」。
             * 必须在 v.src 之前设置，否则不生效。MediaServer 已返回 ACAO:*，故用 anonymous。 */
            v.crossOrigin = 'anonymous';
            v.src = 'http://127.0.0.1:' + S.serverPort + '/' + encodeURIComponent(job.name);
            v.addEventListener('loadeddata', function () {
                try { v.currentTime = Math.min(0.4, (v.duration || 1) * 0.1); } catch (e) { finish(null, 'seek err'); }
            });
            v.addEventListener('seeked', function () {
                try {
                    var c = document.createElement('canvas');
                    c.width = 192;
                    c.height = Math.max(1, Math.round(v.videoHeight * 192 / (v.videoWidth || 192)));
                    c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
                    var jpeg = c.toDataURL('image/jpeg', 0.7).split(',')[1];
                    finish(jpeg && jpeg.length > 50 ? jpeg : null, jpeg ? null : 'empty capture');
                } catch (e) { finish(null, 'canvas err: ' + (e && e.message || e)); }
            });
            v.addEventListener('error', function () { finish(null, 'video load err'); });
        } catch (e) { finish(null, 'setup err'); }
    }

    function mkThumbToggle() {
        var chip = document.createElement('span');
        chip.className = 'av-fps-chip av-thumb-toggle';
        chip.textContent = (S.meta.thumbs === false ? '🖼 关' : '🖼 开');
        return chip;
    }

    function toggleThumbs() {
        S.meta.thumbs = (S.meta.thumbs === false);   // 默认开
        S.meta.thumbsUserOff = (S.meta.thumbs === false);   // v48c：记下是用户手动关的，不再被自动恢复覆盖
        saveAll(false);
        renderList();
        renderPos();
        dlog('thumbs toggled -> ' + (S.meta.thumbs === false ? 'off' : 'on') + ' (user)');
    }

    function startFpsEdit() {
        if (S.meta.mode !== 'video' || fpsEditing) return;
        fpsEditing = true;
        var inp = document.createElement('input');
        inp.className = 'av-fps-input';
        inp.type = 'text';
        inp.value = S.fps ? String(Math.round(S.fps * 1000) / 1000) : String(effFps());
        posEl.innerHTML = '';
        posEl.appendChild(inp);
        var hint = document.createElement('span');
        hint.className = 'av-fps-hint';
        hint.textContent = S.meta.fpsSource === 'native' ? '回车确认' : '回车确认';
        posEl.appendChild(hint);
        if (S.meta.fpsSource !== 'native' && S.meta.nativeFps) {
            var useN = document.createElement('button');
            useN.className = 'av-fps-native';
            useN.textContent = '用原生值 ' + trim1(S.meta.nativeFps);
            useN.addEventListener('mousedown', function (e) { e.preventDefault(); });   // 防 input blur 先移除按钮
            useN.addEventListener('click', function () {
                S.meta.fps = S.meta.nativeFps;
                S.meta.fpsSource = 'native';
                S.fps = S.meta.nativeFps;
                saveAll(false);
                fpsEditing = false;
                renderPos();
                toast('已采用容器原生帧率');
            });
            posEl.appendChild(useN);
        }
        inp.focus();
        inp.select();
        var done = function (commit) {
            if (!fpsEditing) return;
            if (commit) {
                var v = parseFloat(inp.value);
                if (v > 0 && v <= 240) {
                    S.meta.fps = v;
                    S.meta.fpsSource = 'manual';
                    S.fps = v;
                    saveAll(false);
                }
            }
            fpsEditing = false;
            renderPos();
        };
        inp.addEventListener('keydown', function (ev) {
            if (ev.key === 'Enter') done(true);
            else if (ev.key === 'Escape') done(false);
        });
        inp.addEventListener('blur', function () { done(false); });
    }

    function mediaMeta() {
        var cap = window.Capacitor;
        var p = (cap && cap.Plugins && cap.Plugins.MediaServer) || null;
        if (!p || !S.serverPort) return Promise.resolve(null);
        var f = S.files[S.cur];
        if (!f) return Promise.resolve(null);
        return p.probeMeta({ name: f.name }).then(function (r) {
            return (r && r.ok) ? r : null;
        }).catch(function () { return null; });
    }

    /* ===== v68：10bit 素材探测 =====
     * 为什么不能只靠 canPlayType：实测它对 avc1.6E0033（High 10）也返回
     * "probably"，骗得过后端判断。真正靠得住的是原生 MediaFormat 的
     * KEY_PROFILE（0x10=High10 / 0x20=High422 / 0x40=High444）。
     * 探测到不可解就直接给明白话，不再让 <video> 反复撞 code=4。 */
    function probeCodec(f) {
        if (!f) return Promise.resolve(null);
        if (S.codec[f.name]) return Promise.resolve(S.codec[f.name]);
        var cap = window.Capacitor;
        /* v72：probeCodec 在 MediaTranscode 插件上，不在 MediaServer 上。
         * v68 起这里写的是 MediaServer.probeCodec —— 那个方法从来不存在，
         * 于是 `!p.probeCodec` 恒真、直接返回 null，10bit 闸门一次都没触发过，
         * 真机只能看到 <video> 自己的 code=4（2026-11-16 真机日志实证）。
         * 现在两个插件都试：优先 MediaTranscode，回退 MediaServer（兼容旧包）。 */
        var p = (cap && cap.Plugins && cap.Plugins.MediaTranscode) || null;
        if (!p || !p.probeCodec) p = (cap && cap.Plugins && cap.Plugins.MediaServer) || null;
        var baseUri = S.meta.clipsUri || S.meta.folderUri;
        if (!p || !p.probeCodec || !S.meta || !baseUri) return Promise.resolve(null);
        return p.probeCodec({ uri: baseUri, name: f.name }).then(function (r) {
            if (!r || !r.ok) return null;
            S.codec[f.name] = r;
            return r;
        }).catch(function () { return null; });
    }

    function codecBlockedText(info) {
        var prof = (info && info.profileName) || '非 8bit';
        var bits = info && info.bitDepth ? (info.bitDepth + 'bit') : '';
        var dim = info && info.width ? (info.width + '×' + info.height) : '';
        return '这段素材是 H.264 ' + prof + (bits ? ' / ' + bits : '') +
            (dim ? ' / ' + dim : '') + '，本机硬件解码器不支持（只支持 8bit）。' +
            '若实际播放失败，点右上角「📄」查看建议格式。';
    }

    /* 转码插件（v68 新增） */
    function txPlug() {
        var cap = window.Capacitor;
        return (cap && cap.Plugins && cap.Plugins.MediaTranscode) || null;
    }

    function requestNativeMeta() {
        if (S.meta.mode !== 'video') return;
        mediaMeta().then(function (m) {
            if (!m) return;
            // v45p：吸附收紧到 2.5%（v45o 的 6% 会把乱序采样得到的乱值错误吸附到 29.97/25）
            // v155：改为最近匹配。列表里 23.976 排在 24 前，旧的「取第一个命中」会把设备端
            // (帧数-1)/跨度算出的 23.990（24fps 源的取整误差）错吸到 23.976；最近匹配才选 24。
            if (m.fps && m.fps > 1 && m.fps <= 240) {
                var _bf = null, _bd = Infinity;
                for (var i = 0; i < COMMON_FPS.length; i++) {
                    var _d = Math.abs(m.fps - COMMON_FPS[i]);
                    if (_d < _bd) { _bd = _d; _bf = COMMON_FPS[i]; }
                }
                if (_bf && _bd / _bf < 0.025) m.fps = _bf;
            }
            dlog('probeMeta fps=' + m.fps + ' rot=' + m.rotation + ' ' + m.width + 'x' + m.height);
            S.meta.nativeFps = m.fps || null;
            S.meta.nativeW = m.width || null;
            S.meta.nativeH = m.height || null;
            S.meta.nativeRot = m.rotation || null;
            if (!m.fps || m.fps <= 1 || m.fps > 240) return;
            if (S.meta.fpsSource !== 'manual' && S.meta.fpsSource !== 'native') {
                S.meta.fps = m.fps;
                S.meta.fpsSource = 'native';
                S.fps = m.fps;
                saveAll(false);
                renderPos();
                renderStepBox();
                toast('帧率（容器原生）：' + trim1(m.fps) + ' fps');
            } else if (S.meta.fpsSource === 'native') {
                S.meta.fps = m.fps;
                S.fps = m.fps;
                saveAll(false);
                renderPos();
            } else if (S.meta.fpsSource === 'manual' && Math.abs(effFps() - m.fps) <= 0.5) {
                // v45p：手填 24 vs 原生 23.976 这类「本质一致」→ 静默采用原生精确值，不再反复弹提示
                S.meta.fps = m.fps;
                S.meta.fpsSource = 'native';
                S.fps = m.fps;
                saveAll(false);
                renderPos();
                renderStepBox();
            } else if (Math.abs(effFps() - m.fps) > 0.4) {
                toast('提示：手填帧率 ' + trim1(effFps()) + ' 与容器原生 ' + trim1(m.fps) + ' 不一致（点右上角 fps 可改）');
            }
        });
    }

function build() {
        if (S.built) return;
        S.built = true;

        page = el('div', 'av-page');
        page.id = 'avPage';

        // 顶栏（#4：padding 避让系统栏，由 CSS 变量控制）
        topEl = el('div', 'av-top');
        var backBtn = el('button', 'av-top-btn', '← 返回');
        backBtn.addEventListener('click', back);
        topEl.appendChild(backBtn);
        topEl.appendChild(el('div', 'av-top-title', ''));
        /* v51c：📋 关联/更换分镜清单（SAF 单文件授权，持久化后全自动） */
        var sbBtn = el('button', 'av-top-btn', '📋');
        sbBtn.title = '关联分镜清单.csv';
        /* v75：不再做 App 内转码（老板 2026-11-18：App 内转码闪退难维护，改成
         * 「把问题说清楚 + 给出转换规格」，素材在电脑上转好再用）。
         * 按钮平时不显示，只有探测到不可解素材才亮。 */
        var txBtn = el('button', 'av-top-btn', '📄');
        txBtn.title = '这段素材本机解不了，查看需要的格式';
        txBtn.style.display = 'none';
        txBtn.id = 'avTxBtn';
        txBtn.addEventListener('click', function () { showFormatHelp(); });
        topEl.appendChild(txBtn);
        /* 分镜清单（视频）在音频工程里隐藏。
         * 两个按钮都叫「清单」但指的是不同东西：
         * 📋 = 分镜清单.csv（视频分镜），📋 清单 = 切分清单.csv（音频段）。
         * 同一个屏幕上两个都叫清单，老板会点错。
         * 用 syncSpeakerBtn 同样的方式按模式挂/摘，避开 build() 读不到 S.meta 的坑。 */
        sbBtn.setAttribute('data-role', 'storyboard');
        sbBtn.addEventListener('click', function () {
            var p = ms();
            if (!p || !p.pickCsv) { toast('当前环境不支持分镜清单关联'); return; }
            sbDiag('sbBtn pickCsv asking (cur csvUri=' + (S.meta.csvUri || 'none') + ')');
            p.pickCsv().then(function (r) {
                if (!r || !r.uri) { sbDiag('sbBtn pickCsv cancelled'); return; }
                S.meta.csvUri = r.uri;
                S.meta.csvName = r.name || '';
                saveAll(false);
                sbDiag('sbBtn linked name=' + (r.name || '') + ' uri=' + r.uri);
                toast('已关联「' + (r.name || '分镜清单.csv') + '」，正在比对…');
                return p.readText({ uri: r.uri }).then(function (r2) {
                    sbDiag('readText ok charset=' + (r2 && r2.charset || '?') + ' bytes=' + (r2 && r2.bytes || 0));
                    applyStoryboard(r2 && r2.text || '');
                });
            }).catch(function (e) {
                sbDiag('sbBtn pickCsv ERR ' + (e && (e.message || e) || e));
            });
        });
        topEl.appendChild(sbBtn);
        var saveBtn = el('button', 'av-top-btn', '💾 保存');
        saveBtn.addEventListener('click', function () { saveAll(true); });
        topEl.appendChild(saveBtn);
        var expBtn = el('button', 'av-top-btn av-primary', '📤 导出');
        expBtn.addEventListener('click', exportJson);
        topEl.appendChild(expBtn);
        /* v122 需求2：视频工程导出设置（分段帧数/分辨率/画面比例，配合 PC 替换脚本） */
        var cfgBtn = el('button', 'av-top-btn', '⚙️ 设置');
        cfgBtn.setAttribute('data-role', 'exportcfg');
        cfgBtn.addEventListener('click', openExportCfg);
        topEl.appendChild(cfgBtn);
        /* 阶段 1：音频工程的段起点秒来自 切分清单.csv，给一个手动入口 */
        var csvBtn = el('button', 'av-top-btn', '📋 清单');
        csvBtn.setAttribute('data-role', 'csv');
        csvBtn.addEventListener('click', function () {
            if (S.meta && S.meta.mode === 'audio') pickAudioCsv();
            else toast('清单关联只用于音频工程');
        });
        topEl.appendChild(csvBtn);
        /* 阶段 2（F-10）：说话人按钮不在这里建。
         * build() 跑在 open() 里 S.meta 赋值之前，此刻 mode 还读不到——
         * 第一版就是这么写的，结果视频工程切音频工程时按钮永远不出现。
         * 改由 applyStageMode() 按当前 mode 动态挂/摘。 */
        page.appendChild(topEl);

        bodyEl = el('div', 'av-body');
        page.appendChild(bodyEl);

        // 左列表
        sideEl = el('div', 'av-side');
        var sideHead = el('div', 'av-side-head');
        var loadBtn = el('button', 'av-side-load', '📂 加载文件夹');
        loadBtn.addEventListener('click', pickFolder);
        sideHead.appendChild(loadBtn);
        sideEl.appendChild(sideHead);   // v45o：收起按钮已删（老板 21:31）
        /* F-19：判定不了时的弱提示（QA 二轮意见：不能留只写不读的悬空状态）。
         * 默认隐藏；checkRebuild 拿到 unknown 时显示，拿到可信结论后隐藏。 */
        rebuildHintEl = el('div', 'av-side-hint', '');
        rebuildHintEl.style.display = 'none';
        rebuildHintEl.style.padding = '6px 10px';
        rebuildHintEl.style.fontSize = '11px';
        rebuildHintEl.style.lineHeight = '1.45';
        rebuildHintEl.style.color = '#ffd37a';
        rebuildHintEl.style.background = 'rgba(120, 88, 24, 0.18)';
        rebuildHintEl.style.borderBottom = '1px solid rgba(180, 130, 40, 0.35)';
        sideEl.appendChild(rebuildHintEl);
        listEl = el('div', 'av-list');
        sideEl.appendChild(listEl);
        bodyEl.appendChild(sideEl);


        // 右播放区
        mainEl = el('div', 'av-main');
        bodyEl.appendChild(mainEl);

        videoEl = el('video', 'av-video');        videoEl.setAttribute('playsinline', '');
        videoEl.setAttribute('preload', 'auto');
        mainEl.appendChild(videoEl);

        audioCv = el('canvas', 'av-audio');
        mainEl.appendChild(audioCv);

        emptyHint = el('div', 'av-empty');
        emptyTitle = el('div', 'av-empty-t', '还没关联视频文件夹');
        emptyHint.appendChild(emptyTitle);
        emptySub = el('div', 'av-empty-s', '文件列表由所选文件夹自动生成；已打的标记保存在本机不会丢');
        emptyHint.appendChild(emptySub);
        var reAuth = el('button', 'av-empty-btn', '📂 选择视频文件夹');
        reAuth.id = 'avEmptyPick';
        reAuth.addEventListener('click', pickFolder);
        emptyHint.appendChild(reAuth);
        mainEl.appendChild(emptyHint);

        // ===== 右侧竖排控制栏（#1 位置 + #7 放大）=====
        // 上排：⏮ ⏯ ⏭；下排：◀ [步进] ▶
        railEl = el('div', 'av-rail');
        var rr1 = el('div', 'av-rail-row');
        btnPrev = el('button', 'av-ovl-btn av-big', '⏮');
        btnPrev.addEventListener('click', function () { stepFile(-1); });
        rr1.appendChild(btnPrev);
        btnPlay = el('button', 'av-ovl-btn av-big av-play', '▶');
        btnPlay.addEventListener('click', togglePlay);
        rr1.appendChild(btnPlay);
        btnNext = el('button', 'av-ovl-btn av-big', '⏭');
        btnNext.addEventListener('click', function () { stepFile(1); });
        rr1.appendChild(btnNext);
        railEl.appendChild(rr1);

        var rr2 = el('div', 'av-rail-row');
        var stL = el('button', 'av-ovl-btn av-big', '◀');
        stL.addEventListener('click', function () { stepTime(-1); });
        rr2.appendChild(stL);
        stepVal = el('input', 'av-ovl-input av-step');
        stepVal.type = 'text';
        stepVal.addEventListener('change', function () {
            var v = parseFloat(stepVal.value);
            if (v > 0) {
                if (S.meta.mode === 'video') S.meta.stepVideo = Math.max(1, Math.round(v));
                else S.meta.stepAudio = v;
                saveAll(false);
            }
            renderStepBox();
        });
        rr2.appendChild(stepVal);
        var stR = el('button', 'av-ovl-btn av-big', '▶');
        stR.addEventListener('click', function () { stepTime(1); });
        rr2.appendChild(stR);
        railEl.appendChild(rr2);
        mainEl.appendChild(railEl);

        // ===== 工具行（#5 顺序：⤴并入前段 | ✂分割点 | ▦多帧点 | fps）=====
        ovlEl = el('div', 'av-ovl');
        btnChar = el('button', 'av-ovl-btn av-charbtn', '⚑ 角色打标');
        /* 音频没有帧，打标是段级（F-04）；视频原样走时刻级打标，不改 */
        btnChar.addEventListener('click', function () {
            if (S.meta && S.meta.mode === 'audio') openSegTagEditor(); else openTagEditor();
        });
        ovlEl.appendChild(btnChar);
        btnMerge = el('button', 'av-ovl-btn', '⤴ 并入前段');
        btnMerge.addEventListener('click', toggleMerge);
        ovlEl.appendChild(btnMerge);
        btnSplit = el('button', 'av-ovl-btn av-accent', '✂ 分割点');
        btnSplit.addEventListener('click', markSplit);
        ovlEl.appendChild(btnSplit);
        btnMulti = el('button', 'av-ovl-btn av-multi', '▦ 多帧点');
        btnMulti.addEventListener('click', toggleMulti);
        ovlEl.appendChild(btnMulti);
        mainEl.appendChild(ovlEl);

        // ===== 播放条（#2 刻度与进度条同层对齐） =====
        tlWrap = el('div', 'av-tl-wrap');
        var rangeWrap = el('div', 'av-range-wrap');
        ticksEl = el('div', 'av-tl-ticks');
        rangeWrap.appendChild(ticksEl);
        tlRange = el('input', 'av-tl-range');
        tlRange.type = 'range';
        tlRange.min = '0';
        tlRange.max = '1000';
        tlRange.value = '0';
        tlRange.addEventListener('input', function () {
            var D = curDur();
            if (!isFinite(D) || D <= 0) return;
            var t = (parseFloat(tlRange.value) / 1000) * D;
            t = L.snapT(t, S.marks.marks, effFps());
            setTime(t);
            renderPos();
        });
        rangeWrap.appendChild(tlRange);
        tlWrap.appendChild(rangeWrap);
        /* v122 需求2：分段帧数常显标记（进度条上方，用户知道这个帧数是特别关注的） */
        segMarkEl = el('div', 'av-seg-mark', '');
        mainEl.appendChild(segMarkEl);
        mainEl.appendChild(tlWrap);

        // #3：时间/帧数悬浮播放器右上角（独立于底条，避免被挤位）
        // v45l：右上角信息条（帧/时间 + fps 芯片，点芯片进入编辑）
        posEl = el('div', 'av-pos-top');
        /* v53b/c：🎭 角色卡设定入口（renderPos 重绘会重挂，这里首挂一次） */
        posEl.appendChild(mkCharChip());
        posEl.addEventListener('click', function (e) {
            if (S.meta.mode !== 'video') return;
            if (e.target && e.target.classList && e.target.classList.contains('av-thumb-toggle')) { toggleThumbs(); return; }
            if (e.target && e.target.classList && e.target.classList.contains('av-fps-chip')) startFpsEdit();
        });
        mainEl.appendChild(posEl);

        document.body.appendChild(page);

        // 安全区自愈：窗口尺寸/旋转变化时重读（v45d）
        if (!S._safeHooked) {
            S._safeHooked = true;
            var reapply = function () { if (page.classList.contains('open')) applySafeArea(); };
            addEventListener('resize', reapply);
            addEventListener('orientationchange', reapply);
        }

        videoEl.addEventListener('timeupdate', renderPos);
        videoEl.addEventListener('seeked', function () {
            S._seeking = false;
            var want = S._seekWant;
            S._seekWant = null;
            // 目标是最后一次点击的位置：差超过 1/4 帧就再追一次
            // v48c：加追次数上限（2 次）。解码器落地有偏差时，无限重追会死循环、
            // 每次都再付一次 200~450ms 解码成本，反而更卡。
            if (want != null) {
                var d = Math.abs((videoEl.currentTime || 0) - want);
                var retries = S._seekRetry || 0;
                if (d > 0.25 / Math.max(effFps(), 1) && retries < 2) {
                    S._seekRetry = retries + 1;
                    if (retries > 0) dlog('SEEK-RETRY #' + (retries + 1) + ' want=' + fmt2(want) +
                        ' got=' + fmt2(videoEl.currentTime || 0));
                    seekCoalesced(want);
                } else {
                    if (retries >= 2 && d > 0.25 / Math.max(effFps(), 1)) {
                        dlog('SEEK-GIVEUP want=' + fmt2(want) + ' got=' + fmt2(videoEl.currentTime || 0));
                    }
                    S._seekRetry = 0;
                }
            } else {
                S._seekRetry = 0;
            }
            renderPos();
        });
        /* v47：定位计时（诊断「长视频按帧移动越到后半段越慢」）
         * 记「下发 seek → seeked 触发」的延迟，并带上位置比例，
         * 若延迟随位置比例上升即证实与偏移相关（服务端 skip 定位线性成本）。
         * 单条 >400ms 落日志；每 20 次汇总 p50/p90/max。 */
        if (!S._seekHooked) {
            S._seekHooked = true;
            S._seekLog = { n: 0, slow: 0, samples: [], t0: 0 };
            videoEl.addEventListener('seeked', function () {
                var st = S._seekLog;
                if (!st || !st.t0) return;
                var dt = Math.round(performance.now() - st.t0);
                st.t0 = 0;
                var d = curDur();
                var ratio = (isFinite(d) && d > 0) ? Math.round((videoEl.currentTime / d) * 100) : -1;
                st.n++;
                st.samples.push(dt);
                if (st.samples.length > 40) st.samples.shift();
                if (dt >= 400) {
                    st.slow++;
                    dlog('SEEK-SLOW ' + dt + 'ms @' + fmt2(videoEl.currentTime) + 's pos=' + ratio + '% dur=' +
                        (isFinite(d) ? fmt2(d) : '?') + 's');
                }
                if (st.n % 20 === 0) {
                    var arr = st.samples.slice().sort(function (a, b) { return a - b; });
                    var q = function (p) { return arr.length ? arr[Math.min(arr.length - 1, Math.floor(arr.length * p))] : 0; };
                    dlog('SEEK-SUM n=' + st.n + ' slow=' + st.slow + ' p50=' + q(0.5) + 'ms p90=' + q(0.9) +
                        'ms max=' + arr[arr.length - 1] + 'ms');
                }
            });
        }
        videoEl.addEventListener('loadedmetadata', function () {
            // v45n：选中即显示第一帧——部分 WebView loadedmetadata 后画面区仍是黑屏占位，
            // seek 微量触发解码器出第一帧，不用点播放/下一帧
            if (S.meta.mode !== 'audio' && (videoEl.currentTime || 0) === 0) { try { videoEl.currentTime = 0.001; } catch (e) { } }
            renderPos();
        });
        videoEl.addEventListener('error', function () {
            // v45f：视频流加载失败必须留痕（code 4=格式/网络不可用等）
            var ec = videoEl.error && videoEl.error.code;
            dlog('VIDEO-ERR code=' + ec + ' src=' + String(videoEl.src || '').slice(0, 60));
            if (!(S.meta && S.meta.mode === 'audio')) {
                toast('视频加载失败（code=' + ec + '），试试重新选目录或换文件');
            }
        });
        videoEl.addEventListener('play', function () { btnPlay.textContent = '⏸'; startFpsSample(); });
        videoEl.addEventListener('pause', function () { btnPlay.textContent = '▶'; });
        videoEl.addEventListener('ended', function () { btnPlay.textContent = '▶'; renderPos(); });
    }

    function updatePlayBtn() {
        var playing = (S.meta && S.meta.mode === 'audio') ? apPlaying() : !videoEl.paused;
        if (btnPlay) btnPlay.textContent = playing ? '⏸' : '▶';
    }

    function togglePlay() {
        if (!S.files.length || S.cur < 0) { toast('先加载文件夹并选择片段'); return; }
        // v46：音频走 WebAudio 引擎（<video> 对 WAV 解码不可靠）
        if (S.meta.mode === 'audio') {
            if (apPlaying()) {
                apPause();
            } else {
                var fa = S.files[S.cur];
                if (!apHasBuf() && fa) {
                    if (vizCache[fa.name]) apLoad(fa.name);
                    else { toast('音频还在分析，稍等一下再点播放'); return; }
                }
                if (!apPlay()) { toast('播放失败：音频未就绪'); return; }
            }
            updatePlayBtn();
            renderPos();
            return;
        }
        if (videoEl.paused) {
            var pr = videoEl.play();
            if (pr && pr.catch) pr.catch(function () { toast('播放失败：格式或流不可用'); });
        } else {
            videoEl.pause();
        }
    }

    /* ---------- fps 估算（rVFC） ---------- */

    var COMMON_FPS = [23.976, 24, 25, 29.97, 30, 48, 50, 59.94, 60];

    function startFpsSample() {
        if (S.meta.fpsSource === 'manual' && S.fps) return;
        if (S.meta.fpsSource === 'native' && S.meta.fps) return;   // v45l：容器原生值优先，不再采样猜
        if (S.fpsSampling) return;
        if (!('requestVideoFrameCallback' in HTMLVideoElement.prototype)) return;
        S.fpsSampling = true;
        S.vfcSamples = [];
        S.vfcT0 = performance.now();
        var cb = function (now, meta) {
            if (!S.fpsSampling) return;
            S.vfcSamples.push({ t: performance.now(), pd: meta.presentedFrames });
            if (performance.now() - S.vfcT0 < 1000 && !videoEl.paused) {
                videoEl.requestVideoFrameCallback(cb);
            } else {
                finishFpsSample();
            }
        };
        videoEl.requestVideoFrameCallback(cb);
    }

    function finishFpsSample() {
        S.fpsSampling = false;
        var s = S.vfcSamples;
        if (s.length < 4) return;
        var spans = [];
        for (var i = 6; i < s.length; i++) {
            var dt = (s[i].t - s[i - 6].t) / 1000;
            var df = s[i].pd - s[i - 6].pd;
            if (dt > 0.2 && df > 0) spans.push(df / dt);
        }
        if (!spans.length) return;
        spans.sort(function (a, b) { return a - b; });
        var raw = spans[Math.floor(spans.length / 2)];
        var best = COMMON_FPS[0], bd = Infinity;
        COMMON_FPS.forEach(function (f) {
            var d = Math.abs(f - raw);
            if (d < bd) { bd = d; best = f; }
        });
        if (bd / best < 0.06) {
            S.meta.fps = best;
            S.meta.fpsSource = 'auto';
            S.fps = best;
            saveAll(false);
            renderStepBox();
            renderPos();
            toast('已估算 fps=' + best + '（框内可手动修正）');
        }
    }

    /* ---------- 列表 ---------- */

    function setSide(open) {
        sideEl.classList.toggle('closed', !open);
        // v45i：margin 百分比在不同容器解析不确定 → 内联显式赋值（相对 .av-body 宽，-100% 必然全隐藏）
        sideEl.style.marginLeft = open ? '0' : '-100%';

    }

    /* 首帧缩略图：原生 MediaServer.thumb 直接解码首帧 JPEG（base64）。
     * v45n 的 WebView 视频管线方案在真机不可靠（解码懒加载/画布路径），原生一次到位。 */
    /* 缩略图缓存 + 泵（并发 2 + 30ms 间隔）。
     * 会话级缓存：每个文件只解码一次，列表重绘直接命中贴图，不再重复打原生。
     * 容器登记（v48c）：按文件名记录 box，结果晚到也能铺到重建后的新容器上。
     *   —— 旧实现在每次列表重建时清空解码队列，而真机上列表每几秒重建一次，
     *      导致队列永远排不完、缩略图一张都出不来（ISS-001 的三个叠加成因之一）。
     * 日志：不逐条刷失败（58 条×N 遍），队列排空后汇总一条 ok=N fail=M。 */
    var thumbJobs = [];
    var thumbLive = 0;
    var thumbCache = {};      // name -> jpeg(base64)
    var thumbPending = {};    // name -> true（在途，防重）
    var thumbFailCache = {};  // v45t：name -> 失败原因（会话内不再重试，省电省解码器）
    // v45w：页面内视频捕获降级（原生解码栈失败时的第二通道）
    var videoThumbQueue = [];     // { name, box }
    var videoThumbBusy = false;
    var videoThumbTried = {};     // name -> true（每个文件只降级一次）
    var videoThumbLogCount = 0;
    // v45x：原生通道自适应治理
    var consecutiveNativeFails = 0;
    var nativeThumbDisabled = false;
    var NATIVE_THUMB_KEY = 'moyutai.thumbNative';
    function nativeThumbPersistOff() {
        try {
            var raw = localStorage.getItem(NATIVE_THUMB_KEY);
            if (!raw) return false;
            var o = JSON.parse(raw);
            return !!(o && o.off && (Date.now() - (o.ts || 0) < 3 * 86400000));   // 3 天后自动重试原生
        } catch (e) { return false; }
    }
    function nativeThumbPersistSet(off) {
        try {
            if (off) localStorage.setItem(NATIVE_THUMB_KEY, JSON.stringify({ off: true, ts: Date.now() }));
            else localStorage.removeItem(NATIVE_THUMB_KEY);
        } catch (e) { }
    }
    function noteNativeFail(name, msg, box) {
        consecutiveNativeFails++;
        if (consecutiveNativeFails >= 2 && !nativeThumbDisabled) {
            nativeThumbDisabled = true;
            nativeThumbPersistSet(true);
            dlog('native thumb disabled (' + consecutiveNativeFails + ' fails) -> video capture mode');
        }
        if (!videoThumbTried[name]) {
            videoThumbTried[name] = true;
            if (videoThumbQueue.length < 500) videoThumbQueue.push({ name: name, box: box });
            if (videoThumbLogCount < 3) { videoThumbLogCount++; dlog('thumb native fail -> video capture ' + name); }
            setTimeout(videoThumbPump, 50);
        } else {
            thumbFailCount++;
            thumbFailCache[name] = msg;
            if (thumbFailLogged < 3) { thumbFailLogged++; dlog('thumb fail ' + name + ': ' + msg); }
            if (!thumbFailSample) thumbFailSample = name + '(' + msg + ')';
        }
    }
    var thumbFailLogged = 0;  // 只详细记录前 3 条失败（够定位，不刷屏）
    var thumbFailSample = ''; // 汇总里带的第一条失败样例
    var thumbOkCount = 0, thumbFailCount = 0, thumbSummarized = true;
    /* v48c：列表重建后要把已解码结果贴到新容器上。
     * 旧逻辑每次 renderList 都 thumbFlush() 清空队列，而列表在真机上被反复重建，
     * 队列永远排不完 → 缩略图一个都不出。改为按文件名登记容器，解出即铺满所有活着的 box。 */
    var thumbBoxes = {};      // name -> [box]（随列表重建累积，断开即回收）
    function thumbRegister(name, box) {
        if (!thumbBoxes[name]) thumbBoxes[name] = [];
        thumbBoxes[name].push(box);
    }
    function thumbApply(box, jpeg) {
        /* v48c：不能在这里判 isConnected。mkThumb 是作为 appendChild 的实参调用的，
         * 此时 box 尚未接入文档；缓存命中的同步路径会因此被误杀（真机就是缩略图不显示）。 */
        if (!box) return;
        var img = document.createElement('img');
        img.className = 'av-thumb-img';
        img.src = 'data:image/jpeg;base64,' + jpeg;
        box.innerHTML = '';
        box.appendChild(img);
    }
    function thumbPaint(name, jpeg) {
        var arr = thumbBoxes[name] || [];
        var live = [];
        for (var i = 0; i < arr.length; i++) {
            var b = arr[i];
            if (b && b.isConnected) { thumbApply(b, jpeg); live.push(b); }
        }
        thumbBoxes[name] = live;   // 断开的一次回收，防无限累积
    }
    function thumbFlush() {
        // v48c：不再清解码队列（那是缩略图永远出不来的主因），只回收已断开的容器引用
        Object.keys(thumbBoxes).forEach(function (n) {
            thumbBoxes[n] = thumbBoxes[n].filter(function (b) { return b && b.isConnected; });
            if (!thumbBoxes[n].length) delete thumbBoxes[n];
        });
    }
    function thumbSummary() {
        if (thumbSummarized) return;
        thumbSummarized = true;
        if (thumbOkCount || thumbFailCount) dlog('thumbs done ok=' + thumbOkCount + ' fail=' + thumbFailCount + (thumbFailSample ? ' e.g. ' + thumbFailSample : ''));
        thumbOkCount = 0;
        thumbFailCount = 0;
    }
    function thumbEnqueue(f, box) {
        var hit = thumbCache[f.name];
        if (hit) { thumbApply(box, hit); return; }
        if (nativeThumbDisabled || nativeThumbPersistOff()) {
            // v45x：原生解码已被判死（会话连续失败或历史记录）→ 直接走视频捕获
            if (videoThumbQueue.length < 500) videoThumbQueue.push({ name: f.name, box: box });
            setTimeout(videoThumbPump, 30);
            return;
        }
        if (thumbFailCache[f.name]) return; // v45t：失败过的文件本会话不再重试
        if (thumbPending[f.name]) return;   // 在途，等结果（结果回调会按 isConnected 决定是否贴图）
        thumbJobs.push({ f: f, box: box });
        thumbSummarized = false;
        thumbDrain();
    }
    function thumbDrain() {
        while (thumbLive < 2 && thumbJobs.length) {
            var job = thumbJobs.shift();
            thumbLive++;
            thumbPending[job.f.name] = true;
            (function (job) {
                var cap = window.Capacitor;
                var p = cap && cap.Plugins && cap.Plugins.MediaServer;
                if (!p || !p.thumb) { thumbLive--; delete thumbPending[job.f.name]; thumbSummary(); return; }
                // v45x：15s 看门狗——原生挂起不让队列冻死，直接转视频捕获
                var settled = false;
                var watchdog = setTimeout(function () {
                    if (settled) return;
                    settled = true;
                    thumbLive--;
                    delete thumbPending[job.f.name];
                    noteNativeFail(job.f.name, 'native timeout', job.box);
                    if (!thumbJobs.length && !thumbLive) thumbSummary();
                    setTimeout(thumbDrain, 30);
                }, 15000);
                p.thumb({ name: job.f.name }).then(function (r) {
                    if (settled) return;
                    settled = true;
                    clearTimeout(watchdog);
                    thumbLive--;
                    delete thumbPending[job.f.name];
                    consecutiveNativeFails = 0;
                    nativeThumbPersistSet(false);
                    if (r && r.jpeg && String(r.jpeg).length > 50) {
                        thumbCache[job.f.name] = r.jpeg;
                        thumbPaint(job.f.name, r.jpeg);   // v48c：铺到所有活着的容器，不只当前 box
                        thumbOkCount++;
                    } else {
                        thumbFailCount++;
                        thumbFailCache[job.f.name] = 'empty jpeg';
                        if (thumbFailLogged < 3) { thumbFailLogged++; dlog('thumb fail ' + job.f.name + ': empty jpeg'); }
                        if (!thumbFailSample) thumbFailSample = job.f.name + '(empty jpeg)';
                    }
                    if (!thumbJobs.length && !thumbLive) thumbSummary();
                    setTimeout(thumbDrain, 30);
                }).catch(function (e) {
                    if (settled) return;
                    settled = true;
                    clearTimeout(watchdog);
                    thumbLive--;
                    delete thumbPending[job.f.name];
                    noteNativeFail(job.f.name, e && e.message || String(e), job.box);
                    if (!thumbJobs.length && !thumbLive) thumbSummary();
                    setTimeout(thumbDrain, 30);
                });
            })(job);
        }
    }
    var mkThumbCalls = 0;
    function mkThumb(f) {
        mkThumbCalls++;
        if (mkThumbCalls <= 3) dlog('mkThumb #' + mkThumbCalls + ' ' + f.name);
        var box = el('div', 'av-thumb');
        box.appendChild(el('div', 'av-thumb-ph', '▶'));
        thumbRegister(f.name, box);   // v48c：登记容器，解码结果晚到也能贴上
        try { thumbEnqueue(f, box); } catch (e) { dlog('mkThumb enqueue ERR ' + (e && e.message || e)); }
        return box;
    }

    function renderList() {
        /* v48c：无变化不重建。日志显示列表在真机上每 3~5 秒被重建一次（58 项 × mkThumb），
         * 白烧 CPU 且反复打断缩略图队列。用签名挡掉纯重复调用。 */
        var sig = S.files.length + '|' + S.cur + '|' + (S.marks && S.marks.marks.length) + '|' +
            S.serverPort + '|' + (S.meta.thumbs === false ? '0' : '1') + '|' + S.meta.mode +
            /* v122 需求1：名称显示依赖清单台词，清单后到/更新时要重建列表 */
            '|' + Object.keys((S.meta && S.meta.segAnchors) || {}).length;
        if (sig === S._listSig) {
            dlog('renderList skip (unchanged)');
            return;
        }
        S._listSig = sig;
        thumbFlush();   // v48c：只回收已断开的容器引用，不清解码队列
        listEl.innerHTML = '';
        S.files.forEach(function (f, i) {
            var card = el('div', 'av-item' + (i === S.cur ? ' on' : ''));
            var noEl = el('div', 'av-item-no', f.label);
            card.appendChild(noEl);
            if (S.serverPort > 0 && S.meta.mode === 'video' && S.meta.thumbs !== false) {
                noEl.appendChild(mkThumb(f));          // 首帧缩略图贴在序号下（🖼 开关可关）
            }
            var info = el('div', 'av-item-info');
            /* v122 需求1：清单中文台词 → 优先作为名称显示（超长 CSS ellipsis）。
             * 只认 text_zh（中文台词列）——原文列不参与判定：日文原文含汉字会被误当中文。 */
            var _ax = (S.meta && S.meta.segAnchors) ? (S.meta.segAnchors[f.label] || null) : null;
            var _zh = _ax && _ax.text_zh && /[\u4e00-\u9fff]/.test(_ax.text_zh) ? _ax.text_zh : '';
            var _title = _zh || f.name;
            var _nameEl = el('div', 'av-item-name', _title);
            _nameEl.title = f.name + (_zh ? ' ｜ ' + _zh : '');
            info.appendChild(_nameEl);
            info.appendChild(el('div', 'av-item-sub', fmtSize(f.size)));
            card.appendChild(info);
            if (hasMerge(f.label)) card.appendChild(el('div', 'av-item-badge', '⤴'));
            if (hasMulti(f.label)) card.appendChild(el('div', 'av-item-badge', '▦'));
            if (hasCharRef(f.label)) card.appendChild(el('div', 'av-item-badge av-b-char', '🎭'));
            var n = countSplits(f.label);
            if (n) card.appendChild(el('div', 'av-item-badge av-b-split', '✂' + n));
            card.addEventListener('click', function () { selectFile(i); });
            listEl.appendChild(card);
        });
        var on = listEl.querySelector('.av-item.on');
        if (on) on.scrollIntoView({ block: 'nearest' });
        dlog('renderList done files=' + S.files.length + ' port=' + S.serverPort + ' mode=' + S.meta.mode +
            ' thumbs=' + S.meta.thumbs + ' q=' + JSON.stringify({ jobs: thumbJobs.length, live: thumbLive }) +
            ' mkCalls=' + mkThumbCalls);
    }

    function countSplits(seg) {
        var n = 0;
        S.marks.marks.forEach(function (m) {
            if (m.type === 'split' && m.seg === seg) n++;
        });
        return n;
    }
        function hasCharRef(seg) {
        return S.marks.marks.some(function (m) { return m.type === 'char_ref' && m.seg === seg; });
    }

function hasMerge(seg) {
        return S.marks.marks.some(function (m) { return m.type === 'merge_prev' && m.seg === seg; });
    }
    /* v51c：该段是否存在多帧参考点（列表徽标用） */
    function hasMulti(seg) {
        return S.marks.marks.some(function (m) { return m.type === 'multiframe_ref' && m.seg === seg &&
            ((m.frames && m.frames.length) || (m.secs && m.secs.length)); });
    }

    /* ---------- 文件夹 / 服务器 ---------- */

    function pickFolder() {
        var p = ms();
        if (!p) { toast('MediaServer 插件不可用（请用 APK）'); return; }
        dlog('pickFolder: 打开系统目录选择器');
        p.pickFolder().then(function (r) {
            dlog('picked: ' + (r && r.name || '?') + ' uri=' + String(r && r.uri || '').slice(0, 48));
            S.meta.folderUri = r.uri;
            S.meta.folderName = r.name || '';
            saveAll(false);
            return refreshFolder();
        }).catch(function (e) {
            dlog('pick ERR ' + (e && (e.message || e) || e));
            toast('选择目录失败：' + (e && e.message || e));
        });
    }

    /* ================= 阶段 1：音频段锚点（F-18）+ 段级打标（F-04） =================
     *
     * 为什么音频要单独一套：视频的 char_ref 是「某帧上画了遮罩」，音频没有帧，
     * 打标就是「这一段是谁在说话」。所以数据的单位不同，不能共用一套流程。
     */

    /* 读 切分清单.csv 并落进 meta.segAnchors。
     * 三级取用顺序与分镜清单一致（记住的 uri → 上一级同名文件 → 手动选一次），
     * 因为老板的目录结构本来就是 <工作目录>/切分清单.csv + audio/<工程名>/。 */
    var audioCsvGuideShown = false;

    function applyAudioCsv(text) {
        var r = L.anchorsFromCsv(text, S.files);
        if (!r.ok) {
            dlog('audioCsv: parse FAIL ' + r.reason);
            toast('切分清单不可用：' + r.reason);
            return Promise.resolve(false);
        }
        var n = Object.keys(r.anchors).length;
        S.meta.segAnchors = r.anchors;
        saveAll(false);
        if (S.meta) { try { renderList(); } catch (e2) { } }   /* v122 需求1：清单台词入列后立即刷新列表标题（S.meta 未就绪时跳过） */
        dlog('audioCsv: 锚点 ' + n + ' 段，行 ' + r.rows + '，坏行 ' + r.bad +
            (r.unmatched.length ? '，未匹配 ' + r.unmatched.length + '（' + r.unmatched.slice(0, 3).join('/') + '）' : ''));
        if (!n) {
            /* 解析成功但一段都没对上，说明清单和当前目录不是一套——必须说清楚 */
            toast('切分清单里没有一段能对上当前文件，请确认选了正确的清单');
            return Promise.resolve(false);
        }
        if (r.unmatched.length) {
            toast('已读 ' + n + ' 段起点秒；' + r.unmatched.length + ' 段在清单里但目录中没有');
        } else {
            toast('已从切分清单读取 ' + n + ' 段起点秒');
        }
        return Promise.resolve(true);
    }

    function tryAutoAudioCsv() {
        if (!S.meta || S.meta.mode !== 'audio') return Promise.resolve(false);
        var p = ms();
        if (!p) return Promise.resolve(false);
        /* ① 记住的 uri */
        if (S.meta.audioCsvUri) {
            return p.readText({ uri: S.meta.audioCsvUri }).then(function (r) {
                return applyAudioCsv(r && r.text || '');
            }).catch(function (e) {
                dlog('audioCsv: readText ERR ' + (e && (e.message || e) || e));
                S.meta.audioCsvUri = null; saveAll(false);
                return false;
            });
        }
        /* ② 上一级同名文件（SAF 只能靠原生反推父目录） */
        if (p.findSiblingCsv) {
            return p.findSiblingCsv({ uri: S.meta.folderUri, name: '切分清单.csv' }).then(function (r) {
                if (r && r.found && r.uri) {
                    S.meta.audioCsvUri = r.uri;
                    S.meta.audioCsvName = r.name || '切分清单.csv';
                    saveAll(false);
                    dlog('audioCsv: 上一级命中 ' + String(r.uri).slice(0, 50));
                    return p.readText({ uri: r.uri }).then(function (t) {
                        return applyAudioCsv(t && t.text || '');
                    });
                }
                dlog('audioCsv: 上一级未命中 (' + ((r && r.reason) || '无同名文件') + ')');
                return guidePick();
            }).catch(function (e) {
                dlog('audioCsv: findSiblingCsv ERR ' + (e && (e.message || e) || e));
                return guidePick();
            });
        }
        return guidePick();

        function guidePick() {
            if (audioCsvGuideShown) return Promise.resolve(false);
            audioCsvGuideShown = true;
            if (!p.pickCsv) return Promise.resolve(false);
            /* 不自动弹窗：音频工程可能就想裸打标，强制选清单反而打断。
             * 只给一行提示 + 顶栏按钮，用户想用再点。 */
            toast('未找到切分清单.csv。点顶栏「📋 清单」可导入段起点秒，否则无法校验是否被外部重切');
            return Promise.resolve(false);
        }
    }

    /* 手动选一次切分清单（顶栏按钮） */
    function pickAudioCsv() {
        var p = ms();
        if (!p || !p.pickCsv) { toast('插件不支持选择文件'); return; }
        p.pickCsv().then(function (res) {
            if (!res || !res.uri) return;
            S.meta.audioCsvUri = res.uri;
            S.meta.audioCsvName = res.name || '切分清单.csv';
            saveAll(false);
            return p.readText({ uri: res.uri }).then(function (t) {
                return applyAudioCsv(t && t.text || '');
            }).then(function () {
                checkRebuild();
                renderList();
            });
        }).catch(function (e) {
            dlog('audioCsv: pickCsv ERR ' + (e && (e.message || e) || e));
            toast('读取切分清单失败：' + (e && e.message || e));
        });
    }

    /* ---- 段级打标：一段一条，选角色 + 两个文本框 ---- */
    /* ---- v94：段级打标 = 段内区间打标（老板 2026-12-03 定） ----
     *
     * 一段音频天然一个人。有分割点才切成多个区间，每个区间各自一个角色。
     * 所以界面不能再是「本段角色（多选）」，而是：
     *   区间列表（点选）→ 一个角色下拉（单选）→ 保存。
     * 并入前段的段直接拒绝打标：它的身份属于前一段，标了也没人消费。
     */
    function openSegTagEditor() {
        if (!S.project) { toast('未打开工程'); return; }
        if (S.meta.mode !== 'audio') { openTagEditor(); return; }
        var seg = curSeg();
        if (!seg) { toast('先选择片段'); return; }

        /* v97：并入前段不再禁整个段（老板 08:23：头部区间归上一段，其余区间可打标）。
         * at=0 的头部区间在下面的区间列表里标记「归上一段」且不可选。 */
        var isMerged = !!L.normalizeMerge(S.marks, seg);

        var cards = curCards();
        if (!cards.cards.length) { toast('先设定角色卡'); openCharDialog(); return; }

        var ax = (S.meta.segAnchors || {})[seg] || {};
        var dur = curDur();
        if (!isFinite(dur) || dur <= 0) dur = ax.duration;

        var ranges = L.segRanges(S.marks, seg, dur);          /* [{at,start,end}] */
        var bound = L.segRangeList(S.marks, seg, dur);        /* [{at,cardId,name,...}] */
        var byAt = {};
        bound.forEach(function (r) { byAt[rangeKey(r.at)] = r; });

        /* 光标落在哪个区间就默认选中哪个 —— 「点分割点再打标」的顺手路径 */
        var t0 = curTime();
        var curRange = L.rangeAt(ranges.map(function (r) { return { at: r.at }; }), t0) || ranges[0];
        var selAt = curRange ? Number(curRange.at.toFixed(3)) : 0;
        /* v97：合并段头部区间不可选，默认选中切到第一个可用区间 */
        if (isMerged && selAt <= 1e-6) {
            var alt = ranges.filter(function (r) { return Number(r.at) > 1e-6; })[0];
            if (alt) selAt = Number(alt.at.toFixed(3));
        }

        var mask = el('div', 'cgm-sheet open');
        mask.innerHTML =
            '<div class="cgm-mask"></div>' +
            '<div class="cgm-card" style="max-height:86vh;overflow:auto">' +
            '<div class="cgm-grab"></div>' +
            '<div class="cgm-head"><div class="ttl">段 ' + seg + ' · 角色打标</div>' +
            '<button class="cgm-x" data-close>\u2715</button></div>' +
            '<div class="cgm-body"></div></div>';
        document.body.appendChild(mask);
        var closeMe = function () { if (mask.parentNode) mask.parentNode.removeChild(mask); };
        mask.querySelector('.cgm-mask').addEventListener('click', closeMe);
        mask.querySelector('[data-close]').addEventListener('click', closeMe);

        var body = mask.querySelector('.cgm-body');
        body.style.paddingTop = '12px';

        function fmtS(v) { return (Math.round(v * 100) / 100).toFixed(2); }

        /* ---- v97：目标语言 = 区间级（老板 08:23：每个分割点的目标语言独立）。
         * 工程级 target_lang 仍在（说话人页设置），这里区间未单独设置时回显工程级，
         * 一旦在区间上改过就以区间为准（entry.target_lang），导出到 chars 条目。 ---- */
        var secLang = el('div', 'avs-sec');
        secLang.appendChild(el('div', 'avs-lab', '\uD83C\uDF0D \u76EE\u6807\u8BED\u8A00\uFF08\u672C\u533A\u95F4\uFF09'));
        var langSel = document.createElement('select');
        langSel.style.cssText = 'width:100%;box-sizing:border-box;background:rgba(255,255,255,.07);' +
            'color:#e6ebf2;border:1px solid rgba(255,255,255,.15);border-radius:8px;padding:9px;font-size:13px';
        var LANGS = ['\u666E\u901A\u8BDD', '\u56DB\u5DDD\u8BDD', '\u7CA4\u8BED', '\u9655\u897F\u65B9\u8A00', '\u5317\u4EAC\u8BDD', '\u4E1C\u5317\u8BDD', '\u65E5\u8BED', '\u82F1\u8BED', '\u97E9\u8BED'];
        var oL0 = document.createElement('option');
        oL0.value = ''; oL0.textContent = '\u2014 \u672A\u5355\u72EC\u8BBE\u7F6E\uFF08\u7528\u5DE5\u7A0B\u9ED8\u8BA4\uFF09 \u2014';
        langSel.appendChild(oL0);
        LANGS.forEach(function (nm) {
            var oL = document.createElement('option');
            oL.value = nm; oL.textContent = nm;
            langSel.appendChild(oL);
        });
        langSel.addEventListener('change', function () {
            var ent = curRangeEntry();
            var v = langSel.value;
            if (ent) {
                if (v) ent.target_lang = v; else delete ent.target_lang;
                try { L.upsertSegCharRef(S.marks, seg, null, { start_seconds: ax.start_seconds, duration: dur }); } catch (eL) { }
                saveAll(false);
            } else if (v) {
                /* 区间还没落过角色：先落一条空区间再记语言 */
                var ne = L.upsertSegCharRef(S.marks, seg, [], { start_seconds: ax.start_seconds, duration: dur });
                if (!ne.ranges) ne.ranges = [];
                var hit = null;
                ne.ranges.forEach(function (r) { if (Math.abs((r.at || 0) - selAt) < 1e-6) hit = r; });
                if (hit) hit.target_lang = v;
                else ne.ranges.push({ at: Number(Number(selAt).toFixed(3)), target_lang: v });
                saveAll(false);
            }
            dlog('range target_lang[' + selAt + '] -> ' + (v || '(inherit)'));
            toast(v ? ('\u533A\u95F4\u76EE\u6807\u8BED\u8A00\uFF1A' + v) : '\u5DF2\u6062\u590D\u5DE5\u7A0B\u9ED8\u8BA4');
        });
        secLang.appendChild(langSel);
        body.appendChild(secLang);

        /* v134 MYT-0012 F-10：段级场景（seg 级，不随区间切）。
         * 存 marks 节点内部态 _sceneSel（段字符串）；导出时 av-store 写 node.scene（帧0）
         * 或点级（后续批次接点级 UI）。未设不写；清除 = 删字段（TC-930 反向）。 */
        var secScene = el('div', 'avs-sec');
        /* v149 老板 12-18 21:44：音频工程没有任何场景概念——区块不渲染，也不落 _sceneSel。 */
        var isAudioSeg = !!(S.meta && S.meta.mode === 'audio');
        if (isAudioSeg) secScene.style.display = 'none';
        secScene.appendChild(el('div', 'avs-lab', '🏞 场景（本段）'));
        var sceneSel = document.createElement('select');
        sceneSel.style.cssText = langSel.style.cssText;
        var oS0 = document.createElement('option');
        oS0.value = ''; oS0.textContent = '— 未单独设置（用工程默认）—';
        sceneSel.appendChild(oS0);
        var sceneOpts = (function () {
            if (isAudioSeg || !window.ASSETS || !S.meta.sceneGroupRef) return [];
            return window.ASSETS.sceneOptions ? window.ASSETS.sceneOptions(S.meta.sceneGroupRef) : [];
        })();
        sceneOpts.forEach(function (nm) {
            var oS = document.createElement('option');
            oS.value = nm; oS.textContent = nm;
            sceneSel.appendChild(oS);
        });
        var segNode = (function () {
            var hits = (S.marks.marks || []).filter(function (x) { return x.target === seg; });
            if (hits.length) return hits[0];
            return L.upsertSegCharRef(S.marks, seg, [], { start_seconds: ax.start_seconds, duration: dur });
        })();
        sceneSel.value = segNode._sceneSel || '';
        sceneSel.addEventListener('change', function () {
            var v = sceneSel.value;
            if (isAudioSeg) return;   /* v149：音频工程不落场景字段 */
            if (v) segNode._sceneSel = v; else delete segNode._sceneSel;
            saveAll(false);
            toast(v ? ('段场景：' + v) : '已恢复工程默认');
        });
        secScene.appendChild(sceneSel);
        if (!isAudioSeg) body.appendChild(secScene);

        /* ---- 区间选择 ---- */
        var secA = el('div', 'avs-sec');
        var labA = el('div', 'avs-lab', ranges.length > 1
            ? '\uD83D\uDCCD \u9009\u62E9\u8981\u6253\u6807\u7684\u533A\u95F4\uFF08\u5171 ' + ranges.length + ' \u4E2A\uFF09'
            : '\uD83D\uDCCD \u672C\u6BB5\u533A\u95F4');
        secA.appendChild(labA);

        var rangeBox = el('div');
        rangeBox.style.cssText = 'display:flex;flex-direction:column;gap:6px';
        secA.appendChild(rangeBox);
        body.appendChild(secA);

        var roleSel = document.createElement('select');
        var taNew = document.createElement('textarea');
        /* v95：「需要重新生成音频」复选框已删。
         * 老板定的默认规则：打了角色标签 / 改了替换台词 → 这段就要重新生成，
         * PC 脚本按规则推断，移动端不再让人手动勾。 */

        function paintRanges() {
            rangeBox.innerHTML = '';
            ranges.forEach(function (r) {
                var at = Number(r.at.toFixed(3));
                var b = byAt[rangeKey(at)];
                /* v97：合并段的头部区间归上一段，不可打标 */
                var headBlocked = isMerged && at <= 1e-6;
                var row = el('div');
                var on = Math.abs(at - selAt) < 1e-6 && !headBlocked;
                row.style.cssText = 'display:flex;align-items:center;gap:8px;padding:9px 10px;' +
                    'border-radius:9px;cursor:' + (headBlocked ? 'not-allowed' : 'pointer') + ';' +
                    'border:1px solid ' +
                    (on ? 'rgba(120,160,220,.85)' : 'rgba(255,255,255,.12)') + ';' +
                    'background:' + (on ? 'rgba(48,98,158,.30)' :
                        (headBlocked ? 'rgba(255,255,255,.02)' : 'rgba(255,255,255,.04)')) + ';' +
                    (headBlocked ? 'opacity:.55' : '');
                var tEl = el('div', null, fmtS(r.start) + 's' +
                    (r.end != null && isFinite(r.end) ? ' \u2013 ' + fmtS(r.end) + 's' : ' \u2013 \u7ED3\u5C3E'));
                tEl.style.cssText = 'font-size:12px;color:#cfd8e6;flex:0 0 auto';
                row.appendChild(tEl);
                var who = el('div', null,
                    headBlocked ? '\u2192 \u5F52\u4E0A\u4E00\u6BB5\uFF08\u4E0D\u6253\u6807\uFF09'
                        : (b && b.name ? ('\u2192 ' + b.name) : '\u672A\u6253\u6807'));
                who.style.cssText = 'font-size:11px;margin-left:auto;' +
                    (headBlocked ? 'color:#ffd37a' : (b && b.name ? 'color:#9d8fff' : 'color:#6b7688'));
                row.appendChild(who);
                if (!headBlocked) {
                    row.addEventListener('click', function () {
                        stashEdits();          /* v98：切走前暂存当前编辑，防丢稿 */
                        selAt = at;
                        paintRanges();
                        syncEditor();
                    });
                }
                rangeBox.appendChild(row);
            });
        }

        /* ---- 角色单选 ---- */
        var secB = el('div', 'avs-sec');
        secB.appendChild(el('div', 'avs-lab', '\uD83C\uDFAD \u8FD9\u4E2A\u533A\u95F4\u7684\u89D2\u8272\uFF08\u5355\u9009\uFF09'));
        roleSel.style.cssText = 'width:100%;box-sizing:border-box;background:rgba(255,255,255,.07);' +
            'color:#e6ebf2;border:1px solid rgba(255,255,255,.15);border-radius:8px;padding:9px;font-size:13px';
        secB.appendChild(roleSel);
        body.appendChild(secB);

        function paintRoles() {
            var curB = byAt[rangeKey(selAt)];
            roleSel.innerHTML = '';
            var o0 = document.createElement('option');
            o0.value = '';
            o0.textContent = '\u2014 \u672A\u6253\u6807\uFF08\u6E05\u9664\u6B64\u533A\u95F4\uFF09 \u2014';
            roleSel.appendChild(o0);
            cards.cards.forEach(function (cd) {
                var o = document.createElement('option');
                o.value = cd.name;
                o.textContent = cd.name + (cd.tag ? '\uFF08' + cd.tag + '\uFF09' : '');
                if (curB && (curB.name === cd.name || curB.cardId === cd.id)) o.selected = true;
                roleSel.appendChild(o);
            });
        }

        /* ---- v97 文本：原台词 / 替换台词 / 目标语言 = 区间级（跟随选中区间） ---- */
        var textBox = el('div', 'avs-sec');
        var m0pre = L.segCharRef(S.marks, seg);
        /* 当前选中区间的实时读法：每次 syncEditor 重读，保证切换区间字段跟着切 */
        function curRangeEntry() {
            var mm = L.segCharRef(S.marks, seg);
            if (!mm || !mm.ranges) return null;
            var hit = null;
            mm.ranges.forEach(function (r) { if (Math.abs((r.at || 0) - selAt) < 1e-6) hit = r; });
            return hit;
        }
        var srcEdited0 = (curRangeEntry() && curRangeEntry().text_src_edited) || '';
        var effSrc = srcEdited0 || (ax && ax.text) || '';
        /* v98：切区间前把当前输入框的值暂存进该区间条目（内存态）。
         * 与角色单选同一策略：立即写内存、保存才落盘。否则切走再切回，
         * 未保存的台词/语言会被 syncEditor 用已保存数据覆盖 = 丢稿。 */
        function stashEdits() {
            if (isMerged && selAt <= 1e-6) return;      /* 头部不可编辑，无稿可丢 */
            var tnv = taNew.value;
            var ent = curRangeEntry();
            if (prefilled && tnv === zhText && !(ent && ent.text_new)) tnv = '';   /* 预填未改 ≠ 用户输入 */
            var srcNow = taSrc ? taSrc.value : '';
            var srcChanged = taSrc && cbSrc.checked && srcNow !== ((ax && ax.text) || '');
            var langV = langSel.value;
            var hasAny = tnv.trim() || srcChanged || langV;
            if (!ent && !hasAny) return;                /* 没数据没输入，不用建条目 */
            var m = ent ? L.segCharRef(S.marks, seg) : L.upsertSegCharRef(S.marks, seg, [], { start_seconds: ax.start_seconds, duration: dur });
            if (!m.ranges) m.ranges = [];
            var hit = null;
            m.ranges.forEach(function (r) { if (Math.abs((r.at || 0) - selAt) < 1e-6) hit = r; });
            if (!hit) { hit = { at: Number(Number(selAt).toFixed(3)) }; m.ranges.push(hit); m.ranges.sort(function (a, b) { return (a.at || 0) - (b.at || 0); }); }
            if (tnv.trim()) hit.text_new = tnv; else delete hit.text_new;
            if (srcChanged) hit.text_src_edited = srcNow; else delete hit.text_src_edited;
            if (langV) hit.target_lang = langV; else delete hit.target_lang;
            /* v117：原语言 + 中文台词修改稿（勾选态才有意义，未勾选回落清单值） */
            if (cbSrc.checked && inLang.value.trim()) hit.text_src_lang = inLang.value.trim(); else delete hit.text_src_lang;
            if (cbSrc.checked && taZh && taZh.value.trim() && taZh.value !== zhText) hit.text_zh_edited = taZh.value; else delete hit.text_zh_edited;
            prefilled = false;
        }
        var cbSrc = document.createElement('input');
        var taSrc = document.createElement('textarea');
        if (effSrc) {
            var srcHead = el('div');
            srcHead.style.cssText = 'display:flex;align-items:center;gap:8px;margin-bottom:4px';
            srcHead.appendChild(el('div', 'avs-lab', '\u539F\u53F0\u8BCD'));
            /* v117：原语言标签（随勾选态可编辑，存区间 text_src_lang） */
            var srcLang0 = (curRangeEntry() && curRangeEntry().text_src_lang) || (ax && ax.text_lang) || '';
            var inLang = document.createElement('input');
            inLang.placeholder = '\u539F\u8BED\u8A00?';
            inLang.value = srcLang0;
            inLang.title = '\u539F\u8BED\u8A00\uFF08\u52FE\u9009\u300C\u4FEE\u6539\u300D\u540E\u53EF\u7F16\u8F91\uFF09';
            inLang.style.cssText = 'width:88px;background:rgba(255,255,255,.07);color:#8fd4ff;border:1px solid rgba(255,255,255,.1);border-radius:8px;padding:4px 8px;font-size:11px;margin-left:6px';
            inLang.readOnly = !cbSrc.checked;
            if (!inLang.readOnly) inLang.style.borderColor = 'rgba(157,143,255,.5)';
            srcHead.appendChild(inLang);
            inLang.addEventListener('input', function () {
                var ent = curRangeEntry();
                if (!ent) return;
                if (inLang.value.trim()) ent.text_src_lang = inLang.value.trim(); else delete ent.text_src_lang;
            });
            var srcLab = el('label');
            srcLab.style.cssText = 'font-size:10.5px;color:#8b97ad;display:flex;align-items:center;gap:5px;margin-left:auto';
            cbSrc.type = 'checkbox';
            cbSrc.className = 'avs-src-cb';
            srcLab.appendChild(cbSrc);
            srcLab.appendChild(document.createTextNode('\u4FEE\u6539'));
            srcHead.appendChild(srcLab);
            textBox.appendChild(srcHead);
            taSrc.setAttribute('rows', '2');
            taSrc.className = 'avs-src';
            taSrc.value = effSrc;
            /* v96：已有改动史（text_src_edited）→ 重开保持编辑态，避免保存误清 */
            cbSrc.checked = !!srcEdited0;
            taSrc.readOnly = !cbSrc.checked;
            taSrc.style.cssText = 'width:100%;box-sizing:border-box;background:rgba(255,255,255,.05);' +
                'color:#c3cbd8;border:1px solid rgba(255,255,255,.1);border-radius:8px;padding:8px;font-size:12px;' +
                (taSrc.readOnly ? 'opacity:.75' : 'border-color:rgba(157,143,255,.5)');
            textBox.appendChild(taSrc);
            cbSrc.addEventListener('change', function () {
                if (cbSrc.checked) {
                    taSrc.readOnly = false;
                    taSrc.style.borderColor = 'rgba(157,143,255,.5)';
                    inLang.readOnly = false;
                    inLang.style.borderColor = 'rgba(157,143,255,.5)';
                    taSrc.focus();
                } else {
                    /* 取消勾选 = 放弃修改，回到清单原文（本地预览；若本来就有改动史，
                     * 打开时就是勾选态，不会走到这里误清 —— 见上方 cbSrc.checked 初始化） */
                    taSrc.value = (ax && ax.text) || '';
                    taSrc.readOnly = true;
                    taSrc.style.borderColor = 'rgba(255,255,255,.1)';
                    inLang.value = (ax && ax.text_lang) || '';
                    inLang.readOnly = true;
                    inLang.style.borderColor = 'rgba(255,255,255,.1)';
                }
            });
        }
        var zhText = (ax && ax.text_zh) || '';
        var taZh = document.createElement('textarea');
        if (zhText) {
            /* v118 老板 08:04：中文台词 label+框整体移到替换台词之后（原标签留在原台词区后造成分离）；中间加分隔。 */
            taZh.setAttribute('rows', '2');
            taZh.className = 'avs-src';
            var zhEd0 = (curRangeEntry() && curRangeEntry().text_zh_edited) || '';
            taZh.value = zhEd0 || zhText;
            taZh.readOnly = !cbSrc.checked;
            taZh.style.cssText = 'width:100%;box-sizing:border-box;color:#ffd9a0;background:rgba(180,130,40,.12);border:1px solid rgba(255,255,255,.1);border-radius:8px;padding:8px;font-size:12px;' + (taZh.readOnly ? 'opacity:.75' : 'border-color:rgba(157,143,255,.5)');
            taZh.addEventListener('input', function () {
                var ent = curRangeEntry();
                if (!ent) return;
                if (taZh.value.trim() && taZh.value !== zhText) ent.text_zh_edited = taZh.value; else delete ent.text_zh_edited;
            });
            cbSrc.addEventListener('change', function () {
                if (cbSrc.checked) { taZh.readOnly = false; taZh.style.borderColor = 'rgba(157,143,255,.5)'; taZh.style.opacity = '1'; }
                else { taZh.value = zhText; taZh.readOnly = true; taZh.style.borderColor = 'rgba(255,255,255,.1)'; taZh.style.opacity = '.75'; }
            });
        }
        taNew.setAttribute('rows', '3');
        taNew.className = 'avs-ta';
        /* v96：替换台词为空且没手动改过 → 预填中文台词（方便照着改）。
         * 实际预填在下方 m0.text_new 回填之后统一做（见 taNew.value 赋值处）。 */
        if (zhText && taZh) {   /* v119 老板 08:19：中文翻译紧跟原台词下方（三层：原文→中文翻译→替换台词） */
            textBox.appendChild(el('div', 'avs-lab', '\uD83C\uDF10 \u4E2D\u6587\u7FFB\u8BD1\uFF08\u6E05\u5355\uFF0C\u52FE\u9009\u300C\u4FEE\u6539\u300D\u540E\u53EF\u6539\uFF09'));
            textBox.appendChild(taZh);
        }
        var zhSep = el('div');   /* 替换台词与上方清单区隔开 */
        zhSep.style.cssText = 'height:1px;background:rgba(255,255,255,.12);margin:12px 0 8px';
        textBox.appendChild(zhSep);
        textBox.appendChild(el('div', 'avs-lab', '\u270F\uFE0F \u66FF\u6362\u53F0\u8BCD\uFF08\u914D\u97F3\u7528\uFF09'));
        taNew.style.marginBottom = '2px';
        textBox.appendChild(taNew);
        body.appendChild(textBox);

        /* v95：使用说明（老板要求页面里写清规则） */
        var tip = el('div', 'avs-sec');
        tip.style.cssText = 'font-size:10.5px;color:#6b7688;line-height:1.7;' +
            'background:rgba(255,255,255,.04);border-radius:8px;padding:8px 10px';
        tip.innerHTML =
            '\u2139\uFE0F \u4F7F\u7528\u8BF4\u660E\uFF1A' +
            '\u2460 \u6BB5\u5185\u8981\u533A\u5206\u4E0D\u540C\u89D2\u8272\uFF0C\u5148\u70B9\u5206\u5272\u70B9\u5207\u5F00\uFF0C\u518D\u9010\u4E2A\u533A\u95F4\u9009\u4EBA\u3002' +
            '\u2461 \u53EA\u8981\u7ED9\u533A\u95F4\u6253\u4E86\u89D2\u8272\u6807\u7B7E\u3001\u6216\u586B\u4E86\u66FF\u6362\u53F0\u8BCD\uFF0C\u4FDD\u5B58\u540E\u8FD9\u6BB5\u5C31\u4F1A\u88AB\u8BB0\u4E3A\u300C\u9700\u8981\u91CD\u65B0\u751F\u6210\u97F3\u9891\u300D\uFF08\u4E0D\u9700\u8981\u624B\u52A8\u52FE\u9009\uFF09\u3002' +
            '\u2462 \u5E76\u5165\u524D\u6BB5\u7684\u6BB5\u4E0D\u6253\u6807\u3001\u4E0D\u89E6\u53D1\u91CD\u65B0\u751F\u6210\u3002';
        body.appendChild(tip);

        /* v97：区间级字段读当前选中区间；未选过角色时给空白（文本区照常可编辑，保存时落条目） */
        var m0 = L.segCharRef(S.marks, seg);
        var ent0 = (function () {
            if (!m0 || !m0.ranges) return null;
            var hit = null;
            m0.ranges.forEach(function (r) { if (Math.abs((r.at || 0) - selAt) < 1e-6) hit = r; });
            return hit;
        })();
        taNew.value = (ent0 && ent0.text_new) || '';
        /* v96：预填判定在旧值回填之后重算；v97 起按区间判定 */
        var prefilled = false;
        if (!taNew.value && zhText && !(ent0 && ent0.text_new)) { taNew.value = zhText; prefilled = true; }
        /* 原台词编辑态按区间回填 */
        var entSrcEdited = (ent0 && ent0.text_src_edited) || '';
        if (taSrc && (ax && ax.text)) {
            taSrc.value = entSrcEdited || (ax && ax.text) || '';
            cbSrc.checked = !!entSrcEdited;
            taSrc.readOnly = !cbSrc.checked;
            taSrc.style.borderColor = cbSrc.checked ? 'rgba(157,143,255,.5)' : 'rgba(255,255,255,.1)';
        }
        /* 语言按区间回显：区间单独设过用区间值，否则显示「用工程默认」 */
        var entLang = (ent0 && ent0.target_lang) || '';
        langSel.value = entLang;
        /* 语言区头部提示合并段头部不可用 */
        if (isMerged && selAt <= 1e-6) {
            langSel.disabled = true;
            langSel.style.opacity = '.5';
        }

        function syncEditor() {
            paintRoles(); paintRanges();
            /* v97：切区间 → 文本/语言全部跟随 */
            var ent = curRangeEntry();
            var blocked = isMerged && selAt <= 1e-6;
            var eSrcEdited = (ent && ent.text_src_edited) || '';
            taNew.value = (ent && ent.text_new) || '';
            prefilled = false;
            if (!taNew.value && zhText && !(ent && ent.text_new)) { taNew.value = zhText; prefilled = true; }
            if (taSrc) {
                taSrc.value = eSrcEdited || (ax && ax.text) || '';
                cbSrc.checked = !!eSrcEdited;
                taSrc.readOnly = blocked ? true : !cbSrc.checked;
            }
            langSel.value = (ent && ent.target_lang) || '';
            langSel.disabled = blocked;
            langSel.style.opacity = blocked ? '.5' : '';
            /* v117：原语言/中文台词修改稿跟随区间 */
            if (inLang) {
                inLang.value = (ent && ent.text_src_lang) || (ax && ax.text_lang) || '';
                inLang.readOnly = blocked ? true : !cbSrc.checked;
            }
            if (taZh) {
                var zhE = (ent && ent.text_zh_edited) || '';
                taZh.value = zhE || zhText;
                taZh.readOnly = blocked ? true : !cbSrc.checked;
            }
        }

        roleSel.addEventListener('change', function () {
            /* 单选：选完即写入内存（不落盘），保存时统一落盘 */
            var nm = roleSel.value;
            var card = null;
            cards.cards.forEach(function (c) { if (c.name === nm) card = c; });
            L.setRangeChar(S.marks, seg, selAt, card ? {
                cardId: card.id, name: card.name,
                global_desc: cGlobalDescOf(card), prompt_extend: cPromptExtendOf(card)
            } : null, { start_seconds: ax.start_seconds, duration: dur });
            bound = L.segRangeList(S.marks, seg, dur);
            byAt = {};
            bound.forEach(function (r) { byAt[rangeKey(r.at)] = r; });
            paintRanges();
        });

        paintRanges();
        paintRoles();

        /* ---- 保存 / 取消 ---- */
        var btns = el('div');
        btns.style.cssText = 'display:flex;gap:10px;padding:14px 12px 4px';
        var okB = el('button', 'av-top-btn av-primary', '\u4FDD\u5B58');
        okB.style.flex = '1';
        okB.addEventListener('click', function () {
            stashEdits();   /* v98：保存前把当前输入暂存，与切换同一路径 */
            /* v97：全部按区间落。预填未改 ≠ 用户输入（v96 规则，按区间判）。 */
            var tnv = taNew.value;
            var entNow = curRangeEntry();
            if (prefilled && tnv === zhText && !(entNow && entNow.text_new)) tnv = '';
            var srcNow = taSrc ? taSrc.value : '';
            var srcChanged = taSrc && cbSrc.checked && srcNow !== ((ax && ax.text) || '');
            /* 头部区间（合并段 at=0）不可编辑也不落 */
            var headBlocked = isMerged && selAt <= 1e-6;
            var m = L.segCharRef(S.marks, seg);
            if (!headBlocked) {
                if (!m && (tnv.trim() || srcChanged)) {
                    m = L.upsertSegCharRef(S.marks, seg, [], { start_seconds: ax.start_seconds, duration: dur });
                }
                if (m) {
                    if (!m.ranges) m.ranges = [];
                    var hit = null;
                    m.ranges.forEach(function (r) { if (Math.abs((r.at || 0) - selAt) < 1e-6) hit = r; });
                    if (!hit) { hit = { at: Number(Number(selAt).toFixed(3)) }; m.ranges.push(hit); m.ranges.sort(function (a, b) { return (a.at || 0) - (b.at || 0); }); }
                    if (tnv.trim()) hit.text_new = tnv; else delete hit.text_new;
                    if (srcChanged) hit.text_src_edited = srcNow; else delete hit.text_src_edited;
                    /* v117：原语言/中文台词修改稿随保存落盘（与 stashEdits 同口径） */
                    if (cbSrc.checked && inLang.value.trim()) hit.text_src_lang = inLang.value.trim(); else delete hit.text_src_lang;
                    if (cbSrc.checked && taZh && taZh.value.trim() && taZh.value !== zhText) hit.text_zh_edited = taZh.value; else delete hit.text_zh_edited;
                    /* v95：regen 自动推导（区间级）：本区间有角色或替换台词 → 段级 regen=true。
                     * 只置位不清位。 */
                    var hasRole = L.segRangeList(S.marks, seg, dur).length > 0;
                    if (hasRole || tnv.trim()) m.regen = true;
                }
            }
            saveAll(false);
            renderList(); renderTicks();
            var n = L.segRangeList(S.marks, seg, dur).length;
            toast('\u6BB5 ' + seg + '\uFF1A' + n + ' \u4E2A\u533A\u95F4\u5DF2\u6253\u6807');
            closeMe();
        });
        btns.appendChild(okB);
        var cancelB = el('button', 'av-top-btn', '\u53D6\u6D88');
        cancelB.style.flex = '1';
        cancelB.addEventListener('click', closeMe);
        btns.appendChild(cancelB);
        body.appendChild(btns);
    }

    /* 与 av-store 的兼容层同口径：旧名兜底 */
    function cGlobalDescOf(c) {
        if (!c) return '';
        if (typeof c.global_desc === 'string') return c.global_desc;
        return typeof c.orig_char_desc === 'string' ? c.orig_char_desc : '';
    }
    function cPromptExtendOf(c) {
        if (!c) return '';
        if (typeof c.prompt_extend === 'string') return c.prompt_extend;
        return typeof c.dest_char_desc === 'string' ? c.dest_char_desc : '';
    }

    /* ---- v51b/c：分镜清单诊断日志 ----
     * 只走 dlog（DebugLog 原生日志，「🐞 日志」按钮可见/可发回），
     * 不再另写 localStorage（老板反馈：日志按钮本来就有一套）。 */
    function sbDiag(msg) {
        dlog('sb: ' + msg);
    }

    /* ---- v51/v69：分镜清单自动关联 ----
     * 老板的分镜工程目录：clips/ 与 分镜清单.csv 同级。
     * v69 起三级递进：
     *   ① csvUri 已记住 → 直接读（打开工程零操作）
     *   ② 原生 findSiblingCsv 按 tree 的 rootId 反推上一级 → 找到就读并打点
     *   ③ 探不到（provider 不给父目录）→ 自动弹一次 pickCsv，选完记进 meta
     * 比对失败（镜号数≠视频数/不连续/重复）只 toast 一次原因，绝不部分应用。 */
    var csvGuideShown = false;
    function applyStoryboard(csvText) {
        var parsed = window.__storyboard.parseStoryboardCsv(csvText);
        if (!parsed.ok) {
            /* v151：缺「多参考图」不拦住起点秒。真机 12-20：PC 产的时间码清单
             * 只有镜号+起点秒，解析报缺列后连锚点表都不写，重建检测跟着失明。
             * 这里回退宽松解析，只要镜号+起点秒在，就服务 F-19；打点仍然跳过。 */
            sbDiag('parse FAIL: ' + parsed.error + ' | head=' + String(csvText).slice(0, 60).replace(/[\r\n]+/g, ' '));
            var starts = (window.__storyboard.parseStartSeconds ? window.__storyboard.parseStartSeconds(csvText) : null);
            if (starts && starts.ok) {
                var anchors = {};
                starts.rows.forEach(function (x) {
                    for (var q = 0; q < S.files.length; q++) {
                        if (S.files[q].seq === x.no) { anchors[S.files[q].label] = { start_seconds: x.start }; break; }
                    }
                });
                if (Object.keys(anchors).length) {
                    S.meta.sbAnchors = anchors;
                    saveAll(false);
                    sbDiag('sbAnchors written (start-only) n=' + Object.keys(anchors).length);
                    toast('分镜清单缺「多参考图」列，仅按镜号读段起点秒（不影响打标与导出）');
                    return;
                }
            }
            toast('分镜清单不可用：' + parsed.error);
            return;
        }
        sbDiag('parse ok rows=' + parsed.rows.length + ' no=' + parsed.rows.map(function (x) { return x.no; }).join(',') + ' refs=' + parsed.rows.map(function (x) { return x.refs.join('/'); }).join(','));
        var matched = window.__storyboard.matchStoryboard(parsed.rows, S.files);
        if (!matched.ok) { sbDiag('match FAIL: ' + matched.reason); toast('分镜清单与视频不匹配：' + matched.reason + '，已跳过自动打点'); return; }
        sbDiag('match ok marks=' + matched.marks.length + ' ' + JSON.stringify(matched.marks));
        /* v51c 修复：mark.seg 必须与手动标记一致用 label（字符串）。
         * 此前用数字 seq，所有 UI 比较（m.seg === curSeg()/f.label）全 miss
         * → 播放条刻度与列表徽标都不显示。 */
        matched.marks.forEach(function (mk) {
            var f = null;
            for (var q = 0; q < S.files.length; q++) { if (S.files[q].seq === mk.seg) { f = S.files[q]; break; } }
            mk.seg = f ? f.label : String(mk.seg);
        });
        /* v129：起点秒锚点表——94 行全量落 meta.sbAnchors（镜号→label 与 mark 同规则），
         * 没有「多参考图」的段也有起点（清单是机器产物，权威来源；对齐音频 segAnchors 设计）。
         * 只有 CSV 起点秒列存在才写，避免旧清单把锚点表清成空对象。 */
        var hasStart = parsed.rows.some(function (x) { return x.start != null; });
        if (hasStart) {
            var anchors = {};
            parsed.rows.forEach(function (x) {
                var f = null;
                for (var q = 0; q < S.files.length; q++) { if (S.files[q].seq === x.no) { f = S.files[q]; break; } }
                if (f && x.start != null) anchors[f.label] = { start_seconds: x.start };
            });
            if (Object.keys(anchors).length) {
                S.meta.sbAnchors = anchors;
                sbDiag('sbAnchors written n=' + Object.keys(anchors).length);
            }
        }
        S.marks.marks = window.__storyboard.mergeIntoMarks(S.marks.marks, matched.marks);
        saveAll(false);
        renderTicks(); renderSideHead();
        toast('已按分镜清单自动打点 ' + matched.marks.length + ' 条');
        sbDiag('applied, total marks now ' + S.marks.marks.length);
    }

    /* v127：返回 Promise——调用方要在分镜打点完成后才跑 F-19 指纹比对
     * （真机实锤：checkRebuild 先于打点跑，marks 还没 start_seconds，
     *   93/94 个 '?' 直接误报 REBUILD-UNKNOWN。音频侧早就是这个编排。） */
    function tryAutoStoryboard() {
        if (S.meta.mode !== 'video' || !S.files || !S.files.length) { sbDiag('skip: not video or no files'); return Promise.resolve(); }
        var p = ms();
        if (!p) { sbDiag('skip: no plugin'); return Promise.resolve(); }
        if (S.meta.csvUri) {
            sbDiag('readText uri=' + S.meta.csvUri);
            return p.readText({ uri: S.meta.csvUri }).then(function (r) {
                sbDiag('readText ok charset=' + (r && r.charset || '?') + ' bytes=' + (r && r.bytes || 0) + ' head=' + String(r && r.text || '').slice(0, 60).replace(/[\r\n]+/g, ' '));
                applyStoryboard(r && r.text || '');
            }).catch(function (e) {
                sbDiag('readText ERR ' + (e && (e.message || e) || e));
                toast('分镜清单读取失败（点顶栏 📋 重新选择）：' + (e && e.message || e));
                S.meta.csvUri = null; saveAll(false);
            });
            /* v128: promise 已 return，不再裸 return */
        }
        /* v69（老板 2026-11-15 要求）：授权目录就绪后先去「所选目录的上一级」
         * 找 分镜清单.csv，找到就直接读并打点，不用再点顶栏 📋。
         * SAF 的 tree 授权不覆盖父目录，所以交给原生按 tree 的 rootId 反推父目录；
         * 推不出来（比如某些 provider 不给）才走原来的单文件选择器兜底。 */
        if (p.findSiblingCsv) {
            sbDiag('tryAuto: findSiblingCsv on ' + String(S.meta.folderUri || '').slice(0, 60));
            return p.findSiblingCsv({ uri: S.meta.folderUri, name: '分镜清单.csv' }).then(function (r) {
                if (r && r.found && r.uri) {
                    sbDiag('sibling csv FOUND ' + (r.name || '') + ' -> ' + String(r.uri).slice(0, 60));
                    S.meta.csvUri = r.uri;
                    S.meta.csvName = r.name || '分镜清单.csv';
                    saveAll(false);
                    toast('已自动关联上一级「' + (r.name || '分镜清单.csv') + '」，正在比对…');
                    return p.readText({ uri: r.uri }).then(function (t) {
                        sbDiag('sibling readText ok bytes=' + (t && t.bytes || 0) + ' charset=' + (t && t.charset || '?'));
                        applyStoryboard(t && t.text || '');
                    }).catch(function (e) {
                        sbDiag('sibling readText ERR ' + (e && (e.message || e) || e));
                        toast('上一级分镜清单读取失败：' + (e && e.message || e));
                        S.meta.csvUri = null; saveAll(false);
                    });
                }
                badSibling(r);
            }).catch(function (e) { badSibling({ reason: e && (e.message || e) }); });
        }
        badSibling({ reason: '插件缺 findSiblingCsv' });

        function badSibling(r) {
            var done = function () { resolve(); };   /* v127 */
            sbDiag('sibling csv NOT found (' + ((r && r.reason) || '父目录无同名文件') + ')');
            /* v69 方案 C 兜底（老板 2026-11-15 同意）：上一级探不到，就自动弹
             * 一次「选分镜清单.csv」的系统选择器。SAF 的 tree 授权天生不含父目录，
             * 这一步必须由用户点一次——但只点这一次，选完记进工程 meta，
             * 以后打开这个工程就直接读，不用再点任何导入按钮。 */
            if (csvGuideShown) { done(); return; }
            csvGuideShown = true;
            if (!p.pickCsv) { toast('提示：点顶栏 📋 关联「分镜清单.csv」可自动打多参点'); done(); return; }
            toast('未在上一级找到分镜清单.csv，请选中它（只需选这一次）');
            setTimeout(function () {
                p.pickCsv().then(function (res) {
                    if (!res || !res.uri) { sbDiag('auto pickCsv cancelled'); return; }
                    S.meta.csvUri = res.uri;
                    S.meta.csvName = res.name || '分镜清单.csv';
                    saveAll(false);
                    sbDiag('auto pickCsv ok name=' + (res.name || '') + ' uri=' + String(res.uri).slice(0, 50));
                    return p.readText({ uri: res.uri }).then(function (t) {
                        applyStoryboard(t && t.text || '');
                    });
                }).catch(function (e) {
                    sbDiag('auto pickCsv ERR ' + (e && (e.message || e) || e));
                }).then(done, done);
            }, 600);   // 让 toast 先出来，别让选择器把提示遮住
        }
    }

    function refreshFolder() {
        var p = ms();
        if (!p || !S.meta.folderUri) return Promise.reject(new Error('未授权目录'));
        return p.listFiles({ uri: S.meta.folderUri }).then(function (r) {
            var names = [];
            var sizes = {};
            (r.files || []).forEach(function (f) { names.push(f.name); sizes[f.name] = f.size; });
            /* v71：老板的分镜工程布局 = <父目录>/clips/*.mp4 + <父目录>/分镜清单.csv。
             * 选中父目录时，真正的工程片段全在 clips/ 里，直接列父目录会捞到
             * 无关的 mp4（实测「第八集片段_无字幕.mp4」）。
             * 原生 listFiles 已在有 clips/ 时回传 clipsUri + clipsCount，
             * 这里只要 clips/ 里有媒体就改用它。 */
            /* 修复（2026-12-03 老板真机）：c lips/ 只属于视频工程。
             * 老板的工程目录同时有 clips/（94 个 mp4）和 audio/vocals/（28 个 wav）。
             * 原来只要看到 clips/ 就切过去，音频工程也切——切完按音频扩展名过滤得 0 个文件，
             * segAnchors 一条都挂不上，说话人列表自然是空的。
             * 所以加 mode 判断：只有视频工程才用 clips/。 */
            var wantClips = S.meta && S.meta.mode !== 'audio';
            if (wantClips && r && r.hasClips && r.clipsUri && r.clipsCount > 0 && p.listFilesIn) {
                dlog('clips/ 命中 ' + r.clipsCount + ' 个媒体，改用子目录 ' + String(r.clipsUri).slice(0, 48));
                S.meta.clipsUri = r.clipsUri;
                S.meta.clipsName = r.clipsName || 'clips';
                return p.listFilesIn({ uri: r.clipsUri }).then(function (r2) {
                    var n2 = [];
                    var s2 = {};
                    (r2.files || []).forEach(function (f) { n2.push(f.name); s2[f.name] = f.size; });
                    return { names: n2, sizes: s2, usedClips: true, clipsCount: r.clipsCount };
                });
            }
            /* 2026-12-03（老板要求）：音频工程选工程根目录就该能用。
             * 布局是 <根>/audio/vocals/*.wav，直接列根目录只能看到两个文件夹，
             * 一个音频都不过滤不出来。原生已帮我们探好（hasAudio/audioUri）。
             * 优先用它，比让老板去记「该选哪一层」靠谱。 */
            if (!wantClips && r && r.hasAudio && r.audioUri && r.audioCount > 0 && p.listFilesIn) {
                dlog('audio/ 自动命中 ' + r.audioName + ' 共 ' + r.audioCount + ' 个音频');
                S.meta.audioUri = r.audioUri;
                S.meta.audioName = r.audioName || 'audio';
                return p.listFilesIn({ uri: r.audioUri }).then(function (ra) {
                    var na = [];
                    var sa = {};
                    (ra.files || []).forEach(function (f) { na.push(f.name); sa[f.name] = f.size; });
                    return { names: na, sizes: sa, usedClips: false, usedAudio: true,
                        audioName: r.audioName, hasClips: !!(r && r.hasClips), clipsCount: r && r.clipsCount || 0 };
                });
            }
            return { names: names, sizes: sizes, usedClips: false, hasClips: !!(r && r.hasClips), clipsCount: r && r.clipsCount || 0 };
        }).then(function (picked) {
            S.meta.usedClips = !!picked.usedClips;
            /* v75：没命中 clips/ 就必须把旧值清掉。v74 之前这段在 ensureWriteAccess 里，
             * 转码入口移除后没了主人；但 clipsUri 还挂在 meta 上，换了目录会继续
             * 往旧目录找文件（probeCodec 的 baseUri 也读它）。放在这里更稳：
             * 每次刷新目录都以本次探测结果为准。 */
            if (!picked.usedClips) {
                if (S.meta.clipsUri || S.meta.clipsName) {
                    dlog('clips/ 未命中，清掉旧 clipsUri');
                }
                S.meta.clipsUri = null;
                S.meta.clipsName = null;
            }
            /* 2026-12-03：audio 同理。换了目录但没命中 audio/vocals 时必须清掉旧值，
             * 否则 startServer 会把 audioUri 当 subUri 传给原生，索引到一个
             * 已经不属于本工程的目录，页面请求全 404。 */
            if (!picked.usedAudio) {
                if (S.meta.audioUri || S.meta.audioName) {
                    dlog('audio/ 未命中，清掉旧 audioUri');
                }
                S.meta.audioUri = null;
                S.meta.audioName = null;
            }
            S.files = L.buildFileList(picked.names, S.meta.mode);
            S.files.forEach(function (f) { f.size = picked.sizes[f.name] || 0; });
            dlog('listFiles n=' + S.files.length + (picked.usedClips ? ' (from clips/)' : '') +
                (picked.usedAudio ? ' (from ' + picked.audioName + ')' : ''));
            if (picked.usedClips) toast('已自动加载 clips/ 里的 ' + S.files.length + ' 个片段');
            if (picked.usedAudio) toast('已自动找到音频（' + picked.audioName + '）共 ' + S.files.length + ' 个文件');
            if (!S.files.length) {
                /* 修复：空目录是最难排查的状态——界面看起来“开了工程”，
                 * 实际一个文件没列到。必须把“列了哪个目录、期望什么扩展名”说出来。 */
                /* ⚠ 2026-12-03：这里原来写的是 `r.hasClips`，但 r 只存在于上一个回调里。
                 * 空目录时直接 ReferenceError，r is not defined，把整个 refreshFolder 拖崩，
                 * 老板选根目录就报「选择目录失败：r is not defined」。
                 * 现在从 picked 里取。 */
                var dgHit = !!picked.hasClips;
                var extra = '';
                if (dgHit && S.meta.mode === 'audio') {
                    extra = '（该目录下只有 clips/ 视频分镜；音频在 audio/vocals/ 里，请直接选那个目录）';
                }
                toast('目录里没有' + (S.meta.mode === 'audio' ? '音频' : '视频') +
                    '文件' + extra);
                dlog('listFiles 空结果 mode=' + S.meta.mode +
                    ' hasClips=' + dgHit + ' clipsCount=' + picked.clipsCount);
            }
            renderSideHead();
            /* 阶段 1 / F-18：音频先读 切分清单.csv 拿段锚点，再做 F-19 比对。
             * 顺序不能反：F-19 的指纹就靠这些起点秒，先比对只会得到 unknown。 */
            /* v128：音频链的比对加守卫——视频工程交给下方分镜打点后的编排，
             * 不然音频链 reject 分支会在 marks 还没 start_seconds 时提前比对 → REBUILD-UNKNOWN */
            var audioCheck = function () { if (S.meta && S.meta.mode !== 'video') checkRebuild(); };
            tryAutoAudioCsv().then(audioCheck, audioCheck);
            /* v127：分镜打点完成后才做 F-19 比对（对齐音频侧编排）。
             * 只在视频工程链上（tryAutoStoryboard 内部已判 mode）。 */
            tryAutoStoryboard().then(function () { checkRebuild(); }, function () { checkRebuild(); });
            return startServer();
        }).then(function () {
            renderList();
            if (S.cur < 0 && S.files.length) selectFile(0);
            else if (S.cur >= 0) playCurrent(true);
        }).catch(function (e) {
            dlog('folder/server ERR ' + (e && (e.message || e) || e));
            throw e;
        });
    }

    /* F-19：unknown 是一等公民——既不能当 same 静默，也不能当 first 写指纹。
     * 侧栏给一行弱提示说清「判断不了、原因、等什么」，不弹窗不阻断。 */
    function setRebuildUnknown(v, why) {
        S.rebuildUnknown = !!v;
        if (!rebuildHintEl) return;
        if (v) {
            rebuildHintEl.textContent = '⚠ 外部重建检测暂不可用：' + (why || '缺少段起点秒');
            rebuildHintEl.style.display = 'block';
        } else {
            rebuildHintEl.textContent = '';
            rebuildHintEl.style.display = 'none';
        }
    }

    function renderSideHead() {
        var t = topEl.querySelector('.av-top-title');
        t.textContent = S.project + (S.meta.folderName ? ' · ' + S.meta.folderName : '') +
            '（' + S.files.length + ' 段）';
    }

    /* ---------- F-19：外部重建检测（阶段 0.5） ----------
     *
     * PC 侧 audio_man 重切后 `切分清单.csv` 变了，App 里的标记还挂在旧段号上。
     * 这里只负责「发现并说清楚」，不自动改数据——错位要人拿主意，
     * 自动修会把用户打好的标弄丢（需求 F-19 明确要求）。
     *
     * 起点秒从哪来：
     *   音频 → 跟着 `切分清单.csv` 走（start_seconds 唯一可靠来源，需求 F-18）
     *   视频 → 由分镜清单匹配后的段起点；没分镜清单时文件即段，用序号占位
     * 首次加载（meta.segSig 为空）只记录不报警。
     */
    function startSecOf() {
        return function (f, i) {
            /* 音频：段起点秒来自 切分清单.csv（meta.segAnchors，F-18 的权威来源）。
             * 标记里自带的 start_seconds 只做兜底——标记是用户产物，清单是机器产物，
             * 清单在、就用清单；清单被删了才退到标记上次记下的值。 */
            if (S.meta.mode === 'audio') {
                var ax = (S.meta.segAnchors || {})[f.label];
                if (ax && ax.start_seconds != null) return ax.start_seconds;
                var mk = null;
                (S.marks.marks || []).forEach(function (m) {
                    if (m.seg === f.label && m.start_seconds != null) mk = m;
                });
                return mk ? mk.start_seconds : null;
            }
            /* 视频：优先查分镜锚点表（v129：清单 94 行全量起点，权威来源），
             * mark 里的 start_seconds 只做兜底（用户产物，先到先得）。 */
            var va = (S.meta && S.meta.sbAnchors) ? S.meta.sbAnchors[f.label] : null;
            if (va && va.start_seconds != null) return va.start_seconds;
            var vm = null;
            (S.marks.marks || []).forEach(function (m) {
                if (m.seg === f.label) vm = m;
            });
            if (vm && vm.start_seconds != null) return vm.start_seconds;
            return null;
        };
    }

    function checkRebuild() {
        if (!S.meta || !S.files || !S.files.length) return;
        var r;
        try {
            r = L.checkExternalRebuild(S.meta, S.files, startSecOf());
        } catch (e) {
            dlog('checkRebuild ERR ' + (e && e.message || e));
            return;
        }
        /* 无法判定（段起点秒取不到）：既不能当 same 静默，也不能当 first 写指纹。
         * 音频段的 start_seconds 要等 F-18 才有；在那之前这里必须说实话，
         * 否则「段数不变、起点整体平移」会永远被当成正常，F-19 等于没做。 */
        if (r && r.kind === 'unknown') {
            dlog('REBUILD-UNKNOWN ' + r.msg + ' cur=' + String(r.cur).slice(0, 60));
            if (r.restamp) {
                /* 旧指纹是脏的，但这次有可用数据 → 允许重新记录 */
                L.stampSegSig(S.meta, S.files, startSecOf());
                saveAll(false);
                dlog('旧指纹不可用，已重新记录');
                setRebuildUnknown(false);
                return;
            }
            /* 不写指纹、不弹窗，等 F-18 把数据补齐；但要让人看得见。
             * v151：文案说实话——「暂不可用」的常见原因是关联清单里没有起点秒列，
             * 不是「清单里没有数据」；PC 产的时间码清单把起点秒也带上即可恢复比对。 */
            setRebuildUnknown(true, r.msg || '缺少段起点秒（关联的分镜/切分清单里没有起点秒列，或还没关联清单）');
            return;
        }
        setRebuildUnknown(false);
        if (!r || r.ok) {
            /* 首次加载 → 把指纹记下来，以后才能比 */
            if (r && r.kind === 'first') {
                L.stampSegSig(S.meta, S.files, startSecOf());
                saveAll(false);
                dlog('segSig 首次记录 n=' + S.files.length);
            }
            return;
        }
        /* 不一致：明确告知 + 给出脚本名，绝不静默 */
        dlog('REBUILD-DETECTED ' + r.msg);
        setRebuildUnknown(false);
        var big = el('div', 'av-rebuild-warn');
        big.textContent = '⚠ ' + r.msg;
        page.appendChild(big);
        toast('⚠ ' + r.msg);
        /* 三选一，不替用户做主 */
        var keepMarks = confirm(
            r.msg + '\n\n' +
            '【确定】= 先在 PC 上跑音频重映射脚本，再重新导入：\n' +
            '          audio_marks_remap.py\n' +
            '【取消】= 这次先按现状打开，标记位置可能错。\n\n' +
            '无论选哪个，本工程原始数据都不会被自动改动。'
        );
        if (keepMarks) {
            /* 用户确认要去 PC 侧处理：把指纹更新到当前，下次不再重复弹 */
            L.stampSegSig(S.meta, S.files, startSecOf());
            saveAll(false);
            dlog('用户选择先跑 remap，指纹已更新');
            return;
        }
        /* 用户选择继续看：只提示不阻断，指纹留旧值，下次还会提醒 */
        var tip = el('div', 'av-rebuild-tip');
        tip.textContent = '标记可能错位（未修正）。PC 侧修复后重新加载工程。';
        page.appendChild(tip);
    }

    function startServer() {
        var p = ms();
        if (!p) return Promise.reject(new Error('插件不可用'));
        /* v71：片段在 clips/ 时告诉原生去索引那个子目录（否则按文件名请求会 404）
         * 2026-12-03：音频自动命中 audio/vocals 后同样必须传 subUri。
         * 老板 12:44 日志里 viz ERR Unable to decode audio data 就是这个：
         * 索引扫的是根目录（只有两个文件夹），wav 一个都没进索引，
         * 页面按 seg001_vocals.wav 请求得 404，拿到的 "not found" 自然解不了码。
         * 11:14 那轮是手动选 audio/vocals，folderUri 本身就是正确层，所以没暴露。 */
        var args = { uri: S.meta.folderUri };
        if (S.meta.usedClips && S.meta.clipsUri) args.subUri = S.meta.clipsUri;
        else if (S.meta.audioUri) args.subUri = S.meta.audioUri;
        return p.start(args).then(function (r) {
            S.serverPort = r.port;
        });
    }

    function stopServer() {
        var p = ms();
        if (p) p.stop().catch(function () { });
        S.serverPort = 0;
    }

    /* ---------- 播放 ---------- */

    function selectFile(i) {
        if (i < 0 || i >= S.files.length) return;
        // v48c：同一段重复点不再重建+重载（旧逻辑会白跑一整轮 renderList + 重解 GOP）
        if (i === S.cur && S._loadedSrc) {
            dlog('selectFile same index ' + i + ', skip');
            return;
        }
        S.cur = i;
        renderList();
        playCurrent(true);
    }

    function stepFile(dir) {
        var i = S.cur + dir;
        if (i < 0 || i >= S.files.length) { toast(dir < 0 ? '已是第一条' : '已是最后一条'); return; }
        selectFile(i);
    }

    /* ===== v46：音频时频图（av-viz.js） ===== */
    var vizCache = {};        // name -> { mono, sr, dur, segs }
    var vizKeys = [];         // LRU，最多留 3 个
    var vizBusy = null;       // 正在解码的文件名

    /* 阶段 1（QA 待办）：applyStageMode 曾是音频/视频 UI 的唯一遗留交错点。
     * 现在拆成 applyAudioStage() / applyVideoStage()，两个函数互不知情，
     * 只由 applyStageMode() 做一次分发。这样阶段 1 之后动音频不会再牵到视频。 */
    function applyStageMode() {
        if (!S.meta) return;
        if (S.meta.mode === 'audio') applyAudioStage(); else applyVideoStage();
        syncSpeakerBtn();
    }

    /* 阶段 2（F-10）：说话人入口按模式挂/摘。
     * 为什么不在 build() 里一次性建好：build() 早于 S.meta 赋值，读不到 mode；
     * 而且同一个 page 在切换工程时会复用，静态按钮会残留到视频工程里。 */
    var spkBtnEl = null;
    function syncSpeakerBtn() {
        /* 修复（2026-12-03）：分镜清单按钮只给视频工程。 */
        try {
            var sb = document.querySelector('.av-top [data-role="storyboard"]');
            if (sb) sb.style.display = (S.meta && S.meta.mode === 'audio') ? 'none' : '';
        } catch (e) { }
        /* v123 老板 12-11 真机反馈：📋 清单（音频切分清单）只给音频工程；⚙ 设置只给视频工程。 */
        try {
            var cb = document.querySelector('.av-top [data-role="csv"]');
            if (cb) cb.style.display = (S.meta && S.meta.mode === 'audio') ? '' : 'none';
        } catch (e2) { }
        try {
            var cf = document.querySelector('.av-top [data-role="exportcfg"]');
            if (cf) cf.style.display = (S.meta && S.meta.mode === 'video') ? '' : 'none';
        } catch (e3) { }
        var want = !!(S.meta && S.meta.mode === 'audio');
        if (want && !spkBtnEl) {
            var bar = topEl || document.querySelector('.av-top');
            if (!bar) return;
            spkBtnEl = el('button', 'av-top-btn', '👥 说话人');
            spkBtnEl.addEventListener('click', openSpeakerSheet);
            bar.appendChild(spkBtnEl);
        } else if (!want && spkBtnEl) {
            if (spkBtnEl.parentNode) spkBtnEl.parentNode.removeChild(spkBtnEl);
            spkBtnEl = null;
        }
    }

    /* ==== v122 需求2：导出设置（分段帧数/分辨率/画面比例）+ 分段帧数标记条 ==== */
    /* 默认值：分段帧数 90（老板 12-11 定）；分辨率/比例默认跟随素材。存 meta.exportSettings。
     * PC 端 qwen2_replace_batch_frames 消费 --edit-megapixels/--edit-aspect，分段帧数决定自动分段粒度。 */
    var EXPORT_CFG_DEFAULT = { seg_frames: 90, resolution: '480p', aspect: 'follow', overlap_frames: 15 };

    function exportCfg() {
        var es = (S.meta && S.meta.exportSettings) || {};
        return {
            seg_frames: Number(es.seg_frames) > 0 ? Number(es.seg_frames) : EXPORT_CFG_DEFAULT.seg_frames,
            resolution: es.resolution || EXPORT_CFG_DEFAULT.resolution,
            aspect: es.aspect || EXPORT_CFG_DEFAULT.aspect,
            overlap_frames: es.overlap_frames != null && Number(es.overlap_frames) >= 0 ? Number(es.overlap_frames) : EXPORT_CFG_DEFAULT.overlap_frames
        };
    }
    /* v131：导出兑现层（av-store buildExport 兜底用）——设置页显示什么，导出就是什么 */
    try { window.__avExportCfg = exportCfg; } catch (eCfg) { /* */ }

    function renderSegMark() {
        if (!segMarkEl) return;
        if (!S.meta || S.meta.mode !== 'video') { segMarkEl.textContent = ''; return; }
        var es = exportCfg();
        segMarkEl.textContent = '\u23F1 \u5206\u6BB5\u5E27\u6570\uFF1A' + es.seg_frames + '\u5E27';
    }

    function openExportCfg() {
        if (!S.meta || S.meta.mode !== 'video') { toast('\u8BBE\u7F6E\u4EC5\u89C6\u9891\u5DE5\u7A0B\u53EF\u7528'); return; }
        var es = exportCfg();
        var mask = el('div', 'av-mask');
        var dlg = el('div', 'av-cfg-dlg');
        dlg.appendChild(el('div', 'av-cfg-title', '\u2699\uFE0F \u5BFC\u51FA\u8BBE\u7F6E\uFF08\u914D\u5408 PC \u66FF\u6362\u811A\u672C\uFF09'));

        function row(label) {
            var r = el('div', 'av-cfg-row');
            r.appendChild(el('div', 'av-cfg-lab', label));
            return r;
        }

        /* \u5206\u6BB5\u5E27\u6570 */
        var r1 = row('\u5206\u6BB5\u5E27\u6570\uFF08\u81EA\u52A8\u5206\u6BB5\u7C92\u5EA6\uFF0C\u9ED8\u8BA4 90\uFF09');
        var inFrames = el('input', 'av-cfg-input');
        inFrames.type = 'number'; inFrames.min = '10'; inFrames.max = '600'; inFrames.value = String(es.seg_frames);
        r1.appendChild(inFrames);
        dlg.appendChild(r1);

        /* 续接帧数（v132 老板 12-12 ：分段后段间衔接的重叠帧数；scail2=refframe，viggle=overlap_frames，默认 15） */
        var r1b = row('\u7EED\u63A5\u5E27\u6570');
        var inOverlap = el('input', 'av-cfg-input');
        inOverlap.type = 'number'; inOverlap.min = '0'; inOverlap.max = '60'; inOverlap.value = String(es.overlap_frames);
        r1b.appendChild(inOverlap);
        dlg.appendChild(r1b);

        /* \u76EE\u6807\u5206\u8FA8\u7387 */
        var r2 = row('\u76EE\u6807\u5206\u8FA8\u7387');
        var selRes = el('select', 'av-cfg-input');
        [['follow', '\u8DDF\u968F\u7D20\u6750'], ['360p', '360p'], ['480p', '480p'], ['720p', '720p'], ['1080p', '1080p']].forEach(function (o) {
            var op = el('option', '', o[1]); op.value = o[0]; if (o[0] === es.resolution) op.selected = true; selRes.appendChild(op);
        });
        r2.appendChild(selRes);
        dlg.appendChild(r2);

        /* \u753B\u9762\u6BD4\u4F8B */
        var r3 = row('\u753B\u9762\u6BD4\u4F8B');
        var selAsp = el('select', 'av-cfg-input');
        [['follow', '\u8DDF\u968F\u7D20\u6750'], ['16:9', '16:9'], ['9:16', '9:16'], ['1:1', '1:1'], ['4:3', '4:3']].forEach(function (o) {
            var op = el('option', '', o[1]); op.value = o[0]; if (o[0] === es.aspect) op.selected = true; selAsp.appendChild(op);
        });
        r3.appendChild(selAsp);
        dlg.appendChild(r3);

        /* v134 MYT-0012 F-08/F-10：场景绑定（工程级默认 + 段/点级在打标面板）。
         * meta.sceneGroupRef / meta.sceneDefault；未设不写 meta 字段。 */
        var rScene = row('场景绑定（资产库·场景资产管理）');
        var sceneTxt = el('div', 'av-cfg-lab');
        var sceneBindTxt = (S.meta.sceneGroupRef
            ? ('已绑组「' + (window.ASSETS && window.ASSETS.nameOf ? (window.ASSETS.nameOf(S.meta.sceneGroupRef) || S.meta.sceneGroupRef) : S.meta.sceneGroupRef) + '」' +
               (S.meta.sceneDefault ? '，默认图「' + S.meta.sceneDefault + '」' : '（未设默认图，逐段/逐点选）'))
            : '未绑定');
        sceneTxt.textContent = sceneBindTxt;
        sceneTxt.style.color = '#9d8fff';
        rScene.appendChild(sceneTxt);
        dlg.appendChild(rScene);
        var rSceneBtns = row('');
        var bindB = el('button', 'av-cfg-ok', '选择场景组');
        bindB.addEventListener('click', function () {
            if (!window.ASSETS_UI) { toast('资产库模块未加载', true); return; }
            window.ASSETS_UI.pickGroup().then(function (r) {
                if (!r) return;
                S.meta.sceneGroupRef = r.id;
                S.meta.sceneDefault = null;   /* 换绑组后默认图失效（TC 用例：换绑组下拉刷新） */
                sceneTxt.textContent = '已绑组「' + r.name + '」（未设默认图，逐段/逐点选）';
                saveAll(false);
            });
        });
        var defB = el('button', 'av-cfg-ok', '设工程默认图');
        defB.addEventListener('click', function () {
            if (!S.meta.sceneGroupRef) { toast('先绑定场景组', true); return; }
            if (!window.ASSETS_UI) { toast('资产库模块未加载', true); return; }
            window.ASSETS_UI.pickScene({ groupId: S.meta.sceneGroupRef, current: S.meta.sceneDefault }).then(function (r) {
                if (!r) return;
                S.meta.sceneDefault = r.name;
                sceneTxt.textContent = '已绑组，默认图「' + r.name + '」';
                saveAll(false);
            });
        });
        var clrDefB = el('button', 'av-cfg-cancel', '清除默认图');
        clrDefB.addEventListener('click', function () {
            /* TC-930 反向：清干净不留痕迹（meta 字段直接删除，不写 null） */
            delete S.meta.sceneDefault;
            sceneTxt.textContent = '已绑组（未设默认图，逐段/逐点选）';
            saveAll(false);
            toast('已清除工程默认图');
        });
        rSceneBtns.appendChild(bindB); rSceneBtns.appendChild(defB); rSceneBtns.appendChild(clrDefB);
        dlg.appendChild(rSceneBtns);

        dlg.appendChild(el('div', 'av-cfg-note', '\u8BF4\u660E\uFF1A\u8FD9\u4E9B\u503C\u968F\u5BFC\u51FA\u7684 marks.json \u4EA4\u7ED9 PC \u7AEF\uFF0C\u7531\u66FF\u6362\u811A\u672C\u81EA\u884C\u6D88\u8D39\u3002'));

        var btnRow = el('div', 'av-cfg-btns');
        var okB = el('button', 'av-cfg-ok', '\u4FDD\u5B58');
        var cancelB = el('button', 'av-cfg-cancel', '\u53D6\u6D88');
        btnRow.appendChild(okB); btnRow.appendChild(cancelB);
        dlg.appendChild(btnRow);
        mask.appendChild(dlg);
        document.body.appendChild(mask);

        cancelB.addEventListener('click', function () { document.body.removeChild(mask); });
        mask.addEventListener('click', function (e) { if (e.target === mask) document.body.removeChild(mask); });
        okB.addEventListener('click', function () {
            var v = Number(inFrames.value);
            if (!isFinite(v) || v < 10 || v > 600) { toast('\u5206\u6BB5\u5E27\u6570\u9700\u5728 10~600 \u4E4B\u95F4'); return; }
            var vo = Number(inOverlap.value);
            if (!isFinite(vo) || vo < 0 || vo > 60) { toast('\u7EED\u63A5\u5E27\u6570\u9700\u5728 0~60 \u4E4B\u95F4'); return; }
            if (!S.meta.exportSettings) S.meta.exportSettings = {};
            S.meta.exportSettings.seg_frames = Math.round(v);
            S.meta.exportSettings.overlap_frames = Math.round(vo);
            S.meta.exportSettings.resolution = selRes.value;
            S.meta.exportSettings.aspect = selAsp.value;
            saveAll(false);
            renderSegMark();
            renderTicks();   /* v125：分段帧数改了，进度条分段点同步重绘 */
            document.body.removeChild(mask);
            toast('\u5DF2\u4FDD\u5B58\uFF1A\u5206\u6BB5 ' + Math.round(v) + '\u5E27 / \u7EED\u63A5 ' + Math.round(vo) + '\u5E27\uFF0C\u5BFC\u51FA\u65F6\u968F marks \u4E00\u8D77\u4EA4\u7ED9 PC');
        });
    }

    /* ---- 音频舞台：时频图可见、视频层隐藏、白底深色字 ---- */
    function applyAudioStage() {
        if (videoEl) videoEl.style.display = 'none';
        if (audioCv) audioCv.style.display = 'block';
        if (!page) return;
        page.classList.add('av-audio-mode');
        /* v46c：applyLayoutGuard 用内联样式把颜色写死了（内联优先级高于类选择器），
         * 所以这里必须同时改内联值，否则白底上是浅色字根本看不见。 */
        if (posEl) {
            posEl.style.color = '#1c1c22';
            posEl.style.background = 'rgba(255,255,255,0.58)';
            posEl.style.border = '1px solid rgba(0,0,0,0.1)';
        }
        if (ovlEl) ovlEl.style.background = 'rgba(255,255,255,0.3)';
        if (tlWrap) tlWrap.style.background = 'rgba(255,255,255,0.42)';
        var btns = [btnMerge, btnSplit, btnMulti];
        for (var b = 0; b < btns.length; b++) {
            if (!btns[b]) continue;
            btns[b].style.background = 'rgba(255,255,255,0.74)';
            btns[b].style.color = '';
            btns[b].style.textShadow = '0 1px 1px rgba(255,255,255,0.8)';
            btns[b].style.border = '1px solid rgba(0,0,0,0.14)';
        }
        /* F-07：音频没有帧，多帧参考点按钮不该出现在界面上。
         * 之前只是「点了没意义」，现在直接不给按——按钮在但无效比不在更让人困惑。 */
        if (btnMulti) btnMulti.style.display = 'none';
        if (btnChar) btnChar.style.display = '';
    }

    /* ---- 视频舞台：视频可见、时频图隐藏、深底浅色字 ---- */
    function applyVideoStage() {
        if (videoEl) videoEl.style.display = 'block';
        if (audioCv) audioCv.style.display = 'none';
        if (!page) return;
        page.classList.remove('av-audio-mode');
        if (posEl) {
            posEl.style.color = '#eee';
            posEl.style.background = 'rgba(16,18,24,0.18)';
            posEl.style.border = 'none';
        }
        if (ovlEl) ovlEl.style.background = 'rgba(16,18,24,0.14)';
        if (tlWrap) tlWrap.style.background = 'rgba(16,18,24,0.16)';
        var btns = [btnMerge, btnSplit, btnMulti];
        for (var b = 0; b < btns.length; b++) {
            if (!btns[b]) continue;
            btns[b].style.background = '';
            btns[b].style.color = '';
            btns[b].style.textShadow = '';
            btns[b].style.border = '';
        }
        if (btnMulti) btnMulti.style.display = '';
        if (btnChar) btnChar.style.display = '';
    }

    function vizPlaceholder(txt) {
        if (!audioCv) return;
        var ctx = audioCv.getContext('2d');
        var w = audioCv.clientWidth || 320, h = audioCv.clientHeight || 180;
        ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#999999'; ctx.font = '13px sans-serif'; ctx.textAlign = 'center';
        ctx.fillText(txt, w / 2, h / 2);
    }

    function drawVizCached(name) {
        var c = vizCache[name];
        if (!c) return false;
        try {
            if (!c.scene) c.scene = window.AudioViz.prepare(c.mono, c.sr, {});
            window.AudioViz.render(audioCv, c.scene, curTime(), {});
            return true;
        } catch (e) { dlog('viz redraw ERR ' + (e && e.message || e)); return false; }
    }

    /* v46c：播放头单独重绘（静态层已缓存，这里只描一条线，帧率足够） */
    function drawVizHead() {
        var f = S.files[S.cur];
        if (!f) return;
        var c = vizCache[f.name];
        if (!c || !c.scene) return;
        try { window.AudioViz.render(audioCv, c.scene, curTime(), {}); } catch (e) { }
    }

    function drawAudioViz(f) {
        if (!f || !audioCv || !window.AudioViz) return;
        if (S.serverPort <= 0) return;
        applyStageMode();
        if (drawVizCached(f.name)) { dlog('viz cache hit ' + f.name); return; }
        if (vizBusy === f.name) return;
        vizBusy = f.name;
        vizPlaceholder('正在分析音频…');
        var url = 'http://127.0.0.1:' + S.serverPort + '/' + encodeURIComponent(f.name);
        var mine = f.name;
        fetch(url).then(function (r) { return r.arrayBuffer(); })
            .then(function (buf) { return window.AudioViz.decodeMono(buf); })
            .then(function (res) {
                if (vizBusy === mine) vizBusy = null;
                if (!res.mono.length) throw new Error('解码为空');
                var prep = window.AudioViz.prepare(res.mono, res.sr, {});
                vizCache[mine] = { mono: res.mono, sr: res.sr, dur: res.dur, segs: prep.segs, scene: prep };
                vizKeys.push(mine);
                while (vizKeys.length > 3) { var old = vizKeys.shift(); delete vizCache[old]; }
                // 当前若已切走，不画
                var cur = S.files[S.cur];
                if (!cur || cur.name !== mine) return;
                window.AudioViz.render(audioCv, prep, curTime(), {});
                var out = { segs: prep.segs };
                var curF = S.files[S.cur];
                if (curF && curF.name === mine) apLoad(mine);   // 装载到播放引擎
                renderPos();   // v46：解码后才知道时长，刷新进度条/时间
                renderTicks();
                dlog('viz ok ' + mine + ' dur=' + res.dur.toFixed(2) + 's segs=' + out.segs.length +
                    ' sr=' + res.sr);
            })
            .catch(function (e) {
                if (vizBusy === mine) vizBusy = null;
                dlog('viz ERR ' + mine + ' ' + (e && e.message || e));
                vizPlaceholder('音频分析失败：' + (e && e.message || e));
            });
    }

    /* ===== v46/v76：音频播放引擎已迁至 av-audio-ui.js（F-01） =====
     * 为什么保留这层同名转发而不是全局改调用点：AP 状态在 audio 模式下被
     * 读写了 40+ 处，逐个替换漏一处就是运行时 undefined —— 真机上表现为
     * 白屏而非报错。这里调用点一个不动，只把实现搬走。
     *
     * 注入的三样东西是引擎对 UI 的唯一依赖：取解码结果、刷进度、刷播放头。 */

    var AU = window.__avAudioUi;

    function bindAudioEngine() {
        AU.configure({
            getViz: function (name) { return vizCache[name]; },
            onPos: function () { renderPos(); },
            onPlayBtn: function () { updatePlayBtn(); },
            onVizHead: function () { drawVizHead(); },
            log: function (m) { dlog(m); }
        });
    }

    /* 转发层：签名与旧的 apXxx 完全一致，内部状态由 av-audio-ui.js 持有 */
    function apStop() { AU.stop(); }
    function apLoad(name) { return AU.load(name); }
    function apPlay() { return AU.play(); }
    function apPause() { AU.pause(); }
    function apSeek(t) { AU.seek(t); }
    function startApTicker() { /* ticker 已随引擎搬走，播放时自动启 */ }

    function apTime() {
        /* 视频模式下这个函数也会被 curTime 调到，必须保留 videoEl 分支 */
        if (S.meta.mode !== 'audio') return videoEl.currentTime || 0;
        return AU.time();
    }

    /* 旧的 AP 引用点（updatePlayBtn / curDur / playCurrent）改成读引擎 */
    function apPlaying() { return AU.isPlaying(); }
    function apHasBuf() { return AU.hasBuffer(); }
    function apUnload() { AU.unload(); }


    /* 统一的时间读写（音频走 AP，视频走 <video>） */
    function curTime() {
        return S.meta && S.meta.mode === 'audio' ? apTime() : (videoEl.currentTime || 0);
    }
    /* v48b：seek 合并状态。视频解码 4K 一帧要 200~450ms（实测），
     * 连按时若每次都立刻下发 currentTime，后一次会覆盖前一次的请求，
     * 但进度条只在 seeked 后才更新 → 用户觉得"点了没反应"。 */
    /* v48c：_seeking 必须能自己解锁。seeked 在某些情况下不会派发
     * （目标与当前位相同、解码器拒绝、源正在重载）——而一旦卡在 true，
     * 后续所有 seek 都被当成"在途"只记目标不发请求，画面永久不跟手。 */
    function seekRelease(reason) {
        if (!S._seeking) return;
        S._seeking = false;
        var want = S._seekWant;
        S._seekWant = null;
        dlog('SEEK-RELEASE ' + reason + (want != null ? ' want=' + fmt2(want) : ''));
        // 目标没落到位就补一次，补不上就算了。
        // 补发也受重试上限约束，否则目标不可达时看门狗会每 1.5s 无休止地再试。
        if (want != null) {
            var d = Math.abs((videoEl.currentTime || 0) - want);
            var retries = S._seekRetry || 0;
            if (d > 0.25 / Math.max(effFps(), 1) && retries < 2) {
                S._seekRetry = retries + 1;
                dlog('SEEK-RETRY #' + S._seekRetry + ' want=' + fmt2(want) +
                    ' got=' + fmt2(videoEl.currentTime || 0));
                applySeekNow(want);
                return;
            }
            if (d > 0.25 / Math.max(effFps(), 1)) {
                dlog('SEEK-GIVEUP want=' + fmt2(want) + ' got=' + fmt2(videoEl.currentTime || 0));
            }
        }
        S._seekRetry = 0;
        renderPos();
    }
    function seekCoalesced(t) {
        S._seekWant = t;
        /* v48c：用 videoEl.seeking 判断是否真在途。
         * 不同解码器/不同场景 seeked 不一定派发（目标与当前位相同、
         * 源重载中、无真实媒体），只靠 seeked 解锁会永久卡死。 */
        if (S._seeking && videoEl.seeking) {
            return;          // 真在途：只记目标，等 seeked 追
        }
        applySeekNow(t);
    }
    function applySeekNow(t) {
        S._seeking = true;
        if (S._seekLog) S._seekLog.t0 = performance.now();
        if (S._seekGuard) { clearTimeout(S._seekGuard); }
        S._seekGuard = setTimeout(function () {
            S._seekGuard = null;
            if (S._seeking) seekRelease('watchdog 1500ms');
        }, 1500);
        try {
            videoEl.currentTime = t;
        } catch (e) {
            dlog('SEEK-ERR ' + (e && e.message || e));
            seekRelease('exception');
            return;
        }
        /* 赋值后若元素并没进入 seeking（无真实媒体/已到位），当场解锁，
         * 否则后续所有 seek 都会被误当“在途”而吞掉 —— 这正是真机“不跟手”的根因之一。 */
        if (!videoEl.seeking) {
            S._seeking = false;
            S._seekRetry = 0;          // 已到位：重试计数归零，别让下一次正常 seek 一上来就撞上限
            if (S._seekWant === t) S._seekWant = null;
            if (S._seekGuard) { clearTimeout(S._seekGuard); S._seekGuard = null; }
        }
    }

    function setTime(t) {
        if (S.meta && S.meta.mode === 'audio') { apSeek(t); drawVizHead(); return; }
        seekCoalesced(t);
        renderPos();   // 乐观显示：先让标签/进度条跟上，画面随后
    }

    /* v46：时长来源。视频走 <video>；音频用解码结果兜底
     * （Android WebView / 部分解码栈拿不到音频容器时长，而我们已经解码过整段音频） */
    function curDur() {
        if (S.meta && S.meta.mode === 'audio') {
            var d = AU.duration(null);
            if (d > 0) return d;
            var f0 = S.files[S.cur];
            var c0 = f0 && vizCache[f0.name];
            if (c0 && c0.dur > 0) return c0.dur;
            return 0;
        }
        return videoEl.duration;
    }

    function playCurrent(keepPaused) {
        var f = S.files[S.cur];
        if (!f) return;
        /* v146：probeCodec 的 profile/模拟 configure 不能代表 WebView 对真实视频的解码结果。
         * High 10 手机上已实证可播放；探测结果只供格式说明，绝不预先阻断视频。 */
        S.codecBlocked = false;
        emptyHint.style.display = 'none';
        var isA = S.meta.mode === 'audio';
        if (isA) {
            // 音频：停掉上一段，重置引擎；<video> 完全不参与
            apUnload();
            try { videoEl.pause(); videoEl.removeAttribute('src'); videoEl.load(); } catch (e) { }
            setTime(0);
        } else {
            /* v48c：同一片段不重复装源。旧逻辑每次 playCurrent 都重设 src + load()，
             * 4K 文件重载要重新起流、重新解 GOP，是「越用越卡」的放大器。
             * 列表重建/重绘也会走到这里，所以必须挡住。 */
            var wantSrc = 'http://127.0.0.1:' + S.serverPort + '/' + encodeURIComponent(f.name);
            if (S._loadedSrc === wantSrc && S._loadedName === f.name) {
                dlog('playCurrent skip reload ' + f.name);
            } else {
                S._loadedSrc = wantSrc;
                S._loadedName = f.name;
                S._seekRetry = 0;
                S._seeking = false;
                S._seekWant = null;
                videoEl.src = wantSrc;
                videoEl.load();
            }
        }
        renderList();
        renderPos();
        applyStageMode();
        if (isA) {
            drawAudioViz(f);
            if (vizCache[f.name]) {           // 已分析过：立即装载，按钮马上可用
                apLoad(f.name);
                renderPos();
                renderTicks();
            }
        }
        if (!keepPaused) togglePlay();
        if (!isA) {
            requestNativeMeta();
            /* v146：仅记录素材格式与探测意见；是否能播由真实 <video> 结果决定。 */
            probeCodec(f).then(function (info) {
                if (!info || S._loadedName !== f.name) return;
                dlog('CODEC-PROBE ' + f.name + ' profile=' + info.profile +
                    ' ' + (info.profileName || '') + ' ' + (info.bitDepth || '') +
                    'bit declared=' + info.decodable + ' (informational; playback not blocked)');
            });
        }
    }

    /* v68：给出明白话 + 直达转码入口，而不是让老板看 code=4 */
    function showCodecBlocked(f, info) {
        var i = info || S.codec[f.name] || null;
        var b = document.getElementById('avTxBtn');
        if (b) b.style.display = '';
        if (emptyHint) {
            emptyHint.style.display = 'flex';
            if (emptyTitle) emptyTitle.textContent = '这段素材本机解不了（10bit）';
            var s = emptyHint.querySelector('.av-empty-s');
            if (s) s.textContent = codecBlockedText(i);
        }
        toast('这段素材本机解不了，点右上角 📄 看需要的格式');
    }

    /* ===== v75：素材格式说明（替代 App 内转码） =====
     * 老板 2026-11-18：「你现在不用管视频转码的问题了，你把问题描述清楚就行了，
     * 后面让用户自己去把视频转成适合的格式就行」。
     *
     * 所以这里不再提供转码按钮，只把「为什么放不了 + 要什么格式 + 怎么转」讲清楚。
     * 面板内容分三块：现状诊断（读到什么）、目标规格、ffmpeg 命令（可整段复制）。 */
    function showFormatHelp() {
        var f = S.files[S.cur] || null;
        var info = (f && S.codec[f.name]) || null;
        var lines = [];

        lines.push('【为什么放不出来】');
        if (info) {
            var prof = info.profileName || '未知';
            var bits = info.bitDepth ? info.bitDepth + 'bit' : '未知位深';
            var dim = (info.width && info.height) ? (info.width + '×' + info.height) : '';
            lines.push('当前素材：H.264 ' + prof + ' / ' + bits + (dim ? ' / ' + dim : ''));
        } else {
            lines.push('当前素材：探测不到编码信息（可能是容器或轨道异常）');
        }
        lines.push('设备支持情况因型号和系统而异；探测到 High 10 不代表本机一定无法播放。');
        lines.push('先以当前设备实际播放为准；只有播放失败时才需要考虑转换格式。');
        lines.push('');
        lines.push('【需要的格式】');
        lines.push('容器：MP4（.mp4）');
        lines.push('视频：H.264 / AVC，8bit，yuv420p（4:2:0 8bit）');
        lines.push('Profile：High（Level 4.0 / 4.1 即可）');
        lines.push('分辨率：建议不超过 1920×1080（4K 能解但吃性能）');
        lines.push('音频：AAC，48kHz 或 44.1kHz，立体声');
        lines.push('关键帧：建议每 1 秒一个（-g 按帧率算）');
        lines.push('');
        lines.push('【在电脑上怎么转（ffmpeg）】');
        lines.push('整个目录批量转，输出到 8bit/ 子目录：');
        lines.push('');
        lines.push('ffmpeg -i "输入.mp4" -c:v libx264 -profile:v high -level 4.1 \\');
        lines.push('  -pix_fmt yuv420p -crf 18 -preset medium \\');
        lines.push('  -vf scale=\'min(1920,iw)\':-2 \\');
        lines.push('  -c:a aac -b:a 192k -movflags +faststart "输出.mp4"');
        lines.push('');
        lines.push('不想用命令行的话，HandBrake 选「Fast 1080p30」预设，');
        lines.push('在 Video 页把 Encoder 设成 H.264 (x264)、Profile 设 High、');
        lines.push('Level 设 4.1，输出的就是能放的格式。');
        lines.push('');
        lines.push('转好之后把整个文件夹重新导入本工程即可，文件名保持一致，');
        lines.push('分镜清单里的镜号映射不用改。');

        var txt = lines.join('\n');
        dlog('=== FORMAT HELP ===\n' + txt);

        var ovl = document.createElement('div');
        ovl.style.cssText = 'position:fixed;inset:8px;z-index:99999;background:rgba(16,18,24,0.97);' +
            'color:#dfe3ea;font:12px/1.65 -apple-system,system-ui,sans-serif;padding:14px;' +
            'border-radius:10px;overflow:auto;white-space:pre-wrap;-webkit-user-select:text;user-select:text';
        ovl.textContent = txt;
        var closeBtn = document.createElement('div');
        closeBtn.textContent = '关闭';
        closeBtn.style.cssText = 'position:sticky;bottom:0;margin-top:12px;text-align:center;' +
            'padding:10px;background:#2a3140;border-radius:8px;font-size:14px';
        closeBtn.addEventListener('click', function () { ovl.remove(); });
        ovl.appendChild(closeBtn);
        document.body.appendChild(ovl);
    }

    /* ---------- 位置显示 + 按钮状态 ---------- */

    /* v53c：🎭 角色卡 chip 工厂（renderPos 每次重绘 posEl，chip 需重挂） */
    /* v58：角色卡数据源 = 全局卡组引用（meta.charGroupRef），未引用回退旧工程键 */
    function curCards() {
        var ref = S.meta && S.meta.charGroupRef;
        if (ref && window.CCG) {
            var d = window.CCG.get(ref);
            if (d) return d;
        }
        return L.loadChars(S.project);
    }
    function writeCards(cards) {
        var ref = S.meta && S.meta.charGroupRef;
        if (ref && window.CCG) { window.CCG.saveData(ref, cards); return; }
        L.saveChars(S.project, cards);
    }
    function switchCharGroup(gid) {
        var old = curCards();
        var data = window.CCG.get(gid);
        if (!data) { toast('卡组不存在', true); return; }
        var oldNames = [];
        (S.marks.marks || []).forEach(function (m) {
            var collect = function (cs) { (cs || []).forEach(function (c) { if (c.name && oldNames.indexOf(c.name) < 0) oldNames.push(c.name); }); };
            collect(m.chars); (m.points || []).forEach(function (p) { collect(p.chars); });
        });
        var missing = oldNames.filter(function (nm) {
            return !data.cards.some(function (c) { return c.name === nm; });
        });
        var doSwitch = function () {
            S.meta.charGroupRef = gid;
            L.saveMeta(S.meta);
            /* v59k：只记录选中状态；下次点 🎭 会高亮定位到这组 */
            if (missing.length) {
                toast('已切换，但缺少角色：' + missing.join('、'), true);
            } else if (oldNames.length) {
                toast('切换角色库成功');
            } else {
                toast('已切换卡组：' + (window.CCG.nameOf(gid) || ''));
            }
        };
        if (missing.length) {
            if (window.confirm) {
                if (window.confirm('新卡组缺少以下角色：\n' + missing.join('、') + '\n\n已有打标记录会保留，但无法继续编辑它们的描述。仍要切换吗？')) doSwitch();
            } else { doSwitch(); }
        } else { doSwitch(); }
    }
    function mkCharChip() {
        var chip = el('span', 'av-fps-chip av-char-chip', '🎭 角色卡');
        chip.addEventListener('click', function (e) {
            e.stopPropagation();
            openCharDialog();
        });
        return chip;
    }

    function renderPos() {
        // v48b：正在 seek 时显示"目标时间"，让点击立刻有反馈（画面稍后跟上）
        var t = (S._seeking && S._seekWant != null) ? S._seekWant : curTime();
        var d = curDur();
        if (isFinite(d) && d > 0) {
            tlRange.value = String(Math.round((t / d) * 1000));
        }
        if (S.meta.mode === 'video') {
            if (!fpsEditing) {
                posEl.innerHTML = '';
                posEl.appendChild(mkPosMain(t, d));
                posEl.appendChild(mkFpsChip());
                posEl.appendChild(mkThumbToggle());
                posEl.appendChild(mkCharChip());
            }
            renderTicks();
            renderBtnStates();
            return;
        } else {
            posEl.textContent = fmt2(t) + 's / ' + (isFinite(d) ? fmt2(d) : '0.00') + 's';
        }
        renderTicks();
        renderBtnStates();
    }

    function renderBtnStates() {
        var t = curTime();
        var seg = curSeg();
        var f = effFps();
        var half = 0.5 / f;
        var hitSplit = S.marks.marks.some(function (m) {
            return m.type === 'split' && m.seg === seg && Math.abs(m.at - t) <= half + 1e-9;
        });
        btnSplit.textContent = hitSplit ? '✕ 移除分割点' : '✂ 分割点';
        btnSplit.classList.toggle('av-danger', hitSplit);

        var merged = L.normalizeMerge(S.marks, seg);
        btnMerge.textContent = merged ? '✕ 解除并入' : '⤴ 并入前段';
        btnMerge.classList.toggle('av-danger', !!merged);

        /* v94：打标按钮先无条件复位成默认态。
         * 之前只在 audio 分支设置，切到视频工程时残留「已并入，不打标」的
         * disabled + 灰化——btnChar 是模块级单例，跨工程复用，必须显式清。 */
        btnChar.disabled = false;
        btnChar.style.opacity = '';
        btnChar.textContent = '\u2691 \u89D2\u8272\u6253\u6807';

        if (S.meta.mode === 'audio') {
            /* v94：并入前段的段身份属于前一段，打标按钮直接置灰。
             * 只在视觉上灰掉不够——openSegTagEditor 里也挡了一道，
             * 双击/键盘触发也进不去。 */
            if (merged) {
                /* v97：并入前段仍可打标（头部区间归上一段不可选，其余区间正常） */
                btnChar.disabled = false;
                btnChar.style.opacity = '';
                btnChar.textContent = '\u2691 \u89D2\u8272\u6253\u6807';
            }
            var qA = L.quantize(t, 'audio', 0, S.meta.stepAudio || 0.05);
            var mfA = null;
            S.marks.marks.forEach(function (m) { if (m.type === 'multiframe_ref' && m.seg === seg) mfA = m; });
            var hitA = !!(mfA && mfA.secs && secIdx(mfA.secs, qA) >= 0);
            btnMulti.textContent = hitA ? '✕ 移除此刻' : '▦ 多帧点';
            btnMulti.classList.toggle('av-danger', hitA);
            return;
        }
        var fr = L.frameAt(t, f);
        var mf = null;
        S.marks.marks.forEach(function (m) {
            if (m.type === 'multiframe_ref' && m.seg === seg) mf = m;
        });
        var hitMulti = mf && mf.frames && mf.frames.indexOf(fr) >= 0;
        btnMulti.textContent = hitMulti ? '✕ 移除此帧' : '▦ 多帧点';
        btnMulti.classList.toggle('av-danger', hitMulti);
    }

    function renderTicks() {
        var d = curDur();
        ticksEl.innerHTML = '';
        if (!isFinite(d) || d <= 0) return;
        var seg = curSeg();
        S.marks.marks.forEach(function (m) {
            if (m.seg !== seg) return;
            if (m.type === 'split' && typeof m.at === 'number') {
                var k = el('i', 'av-tick av-tick-split');
                k.style.left = (m.at / d * 100) + '%';
                ticksEl.appendChild(k);
            }
            if (m.type === 'multiframe_ref' && Array.isArray(m.frames)) {
                m.frames.forEach(function (fr) {
                    var t = L.secAtFrame(fr, effFps());
                    if (t <= d) {
                        var k2 = el('i', 'av-tick av-tick-multi');
                        k2.style.left = (t / d * 100) + '%';
                        ticksEl.appendChild(k2);
                    }
                });
            }
            // v46：音频参考点是秒，直接映射；
            // 阶段 1 起音频是段级标签（没有 at），整段有标就画在段首，不假装有精确位置。
            if (m.type === 'char_ref' && typeof m.at === 'number') {
                var kc = el('i', 'av-tick av-tick-char');
                kc.style.left = (m.at / d * 100) + '%';
                ticksEl.appendChild(kc);
            }
            if (m.type === 'multiframe_ref' && Array.isArray(m.secs)) {
                m.secs.forEach(function (s2) {
                    if (s2 <= d) {
                        var k3 = el('i', 'av-tick av-tick-multi');
                        k3.style.left = (s2 / d * 100) + '%';
                        ticksEl.appendChild(k3);
                    }
                });
            }
        });

        /* v125：分段点移出 marks 循环（老板 16:29：没打标的视频也要显示）。
         * 每 seg_frames 帧一个分割位，纯页面显示，不写 marks/导出。
         * v152 老板 12-20：间隔考虑续接帧——90 分段+15 续接时每段新帧只有 75，
         * 标记应落在 90/165/240/315...（原来每 90 画一个，与实际导出切点渐渐错开）。 */
        if (S.meta && S.meta.mode === 'video') {
            var cfg = (typeof exportCfg === 'function') ? exportCfg() : {};
            var per = cfg.seg_frames || 90;
            var step = Math.max(1, per - (cfg.overlap_frames || 0));
            var totalF = d * effFps();
            if (totalF > per) {
                for (var fi = per; fi < totalF; fi += step) {
                    var tS = fi / effFps();
                    if (tS >= d) break;
                    var ks = el('i', 'av-tick av-tick-seg');
                    ks.style.left = (tS / d * 100) + '%';
                    ticksEl.appendChild(ks);
                }
            }
        }
    }

    function curSeg() {
        var f = S.files[S.cur];
        return f ? f.label : null;
    }

    /* ---------- 标记 ---------- */

    /* ---------- 角色打标（v53） ---------- */

    function resolveTagTarget() {
        if (S.cur < 0 || !curSeg()) return { ok: false, why: '先选择片段' };
        var seg = curSeg();
        var f = effFps();
        var tA = curTime();
        var fr = L.frameAt(tA, f);
        if (S.meta.mode === 'audio') return { ok: false, why: '音频模式无帧概念，不支持角色打标' };
        var hits = S.marks.marks.filter(function (m) {
            return m.seg === seg && m.type === 'split' && L.frameAt(m.at, f) === fr;
        });
        if (hits.length) return { ok: true, seg: seg, frame: fr, at: hits[0].at, kind: 'split' };
        var multi = S.marks.marks.find(function (m) {
            return m.seg === seg && m.type === 'multiframe_ref' && (m.frames || []).indexOf(fr) >= 0;
        });
        if (multi) return { ok: true, seg: seg, frame: fr, at: L.secAtFrame(fr, f), kind: 'multi' };
        var merged = S.marks.marks.find(function (m) { return m.type === 'merge_prev' && m.seg === seg; });
        if (merged) return { ok: false, why: '该片段已并入前段，首帧不能再打标' };
        return { ok: true, seg: seg, frame: 0, at: 0, kind: 'first' };
    }

    /* v53：抽帧（原分辨率 canvas）。serverPort HTTP 流 + seeked 抓帧，
     * 与缩略图同链路；失败 reject（openTagEditor 捕获 toast）。 */
    /* v62：抽帧共享一个 <video>。
     * 之前每条 char_ref 都新建 4K 视频元素 → 20 条 ref 就是 20 个解码实例，
     * 叠加 33MB/张的 4K canvas，WebView 直接被系统杀掉（debug_28：92% 闪退、无日志）。
     * 现在整轮导出只用一个解码器，抽帧之间只做 seek；串行队列防止并发 seek。 */
    var _cfVideo = null, _cfSrc = null, _cfChain = Promise.resolve();

    function _cfEnsureVideo() {
        if (_cfVideo) return _cfVideo;
        var v = document.createElement('video');
        v.muted = true;
        v.playsInline = true;
        v.preload = 'auto';
        v.crossOrigin = 'anonymous';
        v.style.cssText = 'position:fixed;left:-2px;top:-2px;width:1px;height:1px;opacity:0;pointer-events:none;';
        document.body.appendChild(v);
        _cfVideo = v;
        return v;
    }

    function _cfReleaseVideo() {
        var v = _cfVideo;
        _cfVideo = null; _cfSrc = null;
        if (!v) return;
        try {
            v.pause();
            v.removeAttribute('src');
            v.load();
            if (v.parentNode) v.parentNode.removeChild(v);
        } catch (e) { }
    }

    /* 抽一帧（串行）：复用解码器，只有换片源时才重新 set src */
    function captureTagFrame(fileName, frame, fps) {
        var run = function () {
            return new Promise(function (resolve, reject) {
                if (S.serverPort <= 0) { reject(new Error('本地服务未启动，无法抽帧')); return; }
                var url = 'http://127.0.0.1:' + S.serverPort + '/' + encodeURIComponent(fileName);
                var v = _cfEnsureVideo();
                var done = false;
                var timer = setTimeout(function () { finish(null, '抽帧超时(12s) ' + fileName + ' @' + frame); }, 12000);
                function finish(canvas, err) {
                    if (done) return;
                    done = true;
                    clearTimeout(timer);
                    v.removeEventListener('loadeddata', onLoaded);
                    v.removeEventListener('seeked', onSeeked);
                    v.removeEventListener('error', onError);
                    if (canvas) resolve(canvas); else reject(new Error(err || '抽帧失败'));
                }
                function onLoaded() {
                    var tSec = L.secAtFrame(frame, fps || effFps());
                    var dur = isFinite(v.duration) ? v.duration : 0;
                    var seekTo = Math.max(0, Math.min(tSec, dur > 0 ? dur - 0.05 : tSec));
                    dlog('tagframe: loaded ' + fileName + ' seek=' + seekTo.toFixed(3) + 's dur=' + (dur || '?'));
                    try { v.currentTime = seekTo; } catch (e) { finish(null, 'seek err: ' + (e && e.message || e)); }
                }
                function onSeeked() {
                    try {
                        var c = document.createElement('canvas');
                        c.width = v.videoWidth || 640;
                        c.height = v.videoHeight || 360;
                        var g = c.getContext('2d');
                        g.drawImage(v, 0, 0, c.width, c.height);
                        dlog('tagframe: drawn ' + c.width + 'x' + c.height + ' @' + frame);
                        finish(c, null);
                    } catch (e) { finish(null, 'canvas err: ' + (e && e.message || e)); }
                }
                function onError() {
                    finish(null, 'video load err ' + fileName + ' code=' + (v.error && v.error.code));
                }
                if (_cfSrc !== url) {
                    _cfSrc = url;
                    v.addEventListener('loadeddata', onLoaded);
                    v.addEventListener('seeked', onSeeked);
                    v.addEventListener('error', onError);
                    v.src = url;
                    try { v.load(); } catch (e) { }
                } else {
                    v.addEventListener('seeked', onSeeked);
                    v.addEventListener('error', onError);
                    onLoaded();
                }
            });
        };
        /* 串行：并发 seek 同一个解码器会互相打断 */
        var p = _cfChain.then(run, run);
        _cfChain = p.catch(function () { });
        return p;
    }

    function openTagEditor() {
        if (!S.project) { toast('未打开工程'); return; }
        dlog('tag: openTagEditor project=' + S.project);
        var cards = curCards();
        if (!cards.cards.length) { toast('先设定角色卡'); openCharDialog(); return; }
        var tgt = resolveTagTarget();
        if (!tgt.ok) { toast(tgt.why); return; }
        dlog('tag: target seg=' + tgt.seg + ' frame=' + tgt.frame + ' kind=' + tgt.kind +
            ' existing=' + (existing ? existing.id : 'new'));
        var existing = L.findCharRefAt(S.marks, tgt.seg, tgt.frame, effFps());
        if (!(window.__img && window.__img.openTagMode)) { toast('打标页模块未就绪'); return; }
        var f = S.files[S.cur];
        (function () {
            toast('正在抽帧…');
            captureTagFrame(f.name, tgt.frame, effFps()).then(function (frameCanvas) {
                window.__img.openTagMode({
                    project: S.project, seg: tgt.seg, frame: tgt.frame, at: tgt.at,
                    kind: tgt.kind, existing: existing || null, cards: cards,
                    frameCanvas: frameCanvas,
                    /* v142：场景 = 本次打标的属性（老板 09:00）。这里只弹选择器并返回待定值，
                     * 不写 marks；真正落盘在 onSceneSave（打标页点「确认」才调用），取消则丢弃。 */
                    scene: tagSceneOf(tgt),
                    onScene: function (pending) { return pickTagScene(tgt, pending); },
                    onSceneSave: function (nm) { saveTagScene(tgt, nm); },
                    /* v138：清除打标回调——清当前帧的点级场景（角色/描述/遮罩由 img-ui 清，
                     * char_ref 由确认后 entries=[] 走既有链路；分割点保留，老板 20:55 拍板） */
                    onClear: function () {
                        var f = effFps();
                        var fr = L.frameAt(tgt.at, f);
                        S.marks.marks.forEach(function (m) {
                            if (m.seg !== tgt.seg) return;
                            if (m.type === 'multiframe_ref' && m._sceneSel) {
                                delete m._sceneSel[String(fr)];
                                if (!Object.keys(m._sceneSel).length) delete m._sceneSel;
                            }
                            if (m.type === 'split' && m._sceneSel && L.frameAt(m.at, f) === fr) {
                                delete m._sceneSel[String(fr)];
                                if (!Object.keys(m._sceneSel).length) delete m._sceneSel;
                            }
                        });
                        saveAll(false);
                        dlog('tag: cleared point scenes seg=' + tgt.seg + ' frame=' + fr);
                    },
                    onDone: function (entries) {
                        /* v55b：全部停用（0 角色）→ 移除该点位 char_ref（打点保留、角标消失） */
                        if (!entries.length) {
                            var rid = null;
                            for (var i = 0; i < S.marks.marks.length; i++) {
                                var m = S.marks.marks[i];
                                if (m.type === 'char_ref' && m.seg === tgt.seg && Math.abs(m.at - tgt.at) < 1e-9) { rid = m.id; break; }
                            }
                            if (rid) L.removeCharRef(S.marks, rid);
                        } else {
                            L.upsertCharRef(S.marks, tgt.seg, tgt.at, entries);
                        }
                        saveAll(false);
                        renderTicks(); renderList(); renderPos();
                        toast('已保存角色打标（' + entries.length + ' 个角色）');
                    },
                    onCancel: function () { }
                });
            }).catch(function (e) {
                dlog('tag: capture fail ' + (e && e.message || e));
                toast('抽帧失败：' + (e && e.message || e), true);
            });
        })();
    }

    function openCharDialog() {
        /* v59k：视频页 🎭 = 纯选择器（选角色组使用），不进编辑 */
        openGroupPicker();
    }
        /* ================= 阶段 2：说话人自动绑定弹层（F-10） =================
     *
     * 三个设计判断，都是吃过亏之后定下的：
     *
     * 1) 从 anchors 取说话人，不从 marks 取。清单是真源；marks 里存的是
     *    「谁被绑成了哪个卡」，两者职责不同，混起来就会出现「清单改了、
     *    UI 还显示旧说话人」的鬼故事。
     * 2) 应用前必须报「影响 N 段」再确认。批量改数据不问一声，等于把
     *    用户的标注当一次性消耗品。
     * 3) 「还原」只删自己绑上去的单角色段，多角色段一律不动 ——
     *    还原不是清空，把别的标注一起抹掉是另一类事故。
     */
    function openSpeakerSheet() {
        if (!S.meta || S.meta.mode !== 'audio') { toast('\u8bf4\u8bdd\u4eba\u7ed1\u5b9a\u53ea\u7528\u4e8e\u97f3\u9891\u5de5\u7a0b'); return; }
        var anchors = S.meta.segAnchors || {};
        if (!Object.keys(anchors).length) {
            toast('\u8fd8\u6ca1\u6709\u5207\u5206\u6e05\u5355\u951a\u70b9\uff0c\u5148\u7528\u300c\uD83D\uDCCB \u6e05\u5355\u300d\u5173\u8054\u4e00\u4e0b');
            return;
        }
        var map = L.loadSpeakerMap(S.project);
        var rows = L.speakersIndex(anchors, map);
        var noSpk = L.unlabeledSpeakerCount(anchors);

        var mask = el('div', 'cgm-sheet open');
        mask.innerHTML =
            '<div class="cgm-mask"></div>' +
            '<div class="cgm-card">' +
            '<div class="cgm-grab"></div>' +
            '<div class="cgm-head"><div class="ttl">\u8bf4\u8bdd\u4eba\u7ed1\u5b9a</div><button class="cgm-x" data-close>\u2715</button></div>' +
            '<div class="cgm-body"><div id="avsBody"></div></div>' +
            '</div></div>';
        document.body.appendChild(mask);
        var closeMe = function () { if (mask.parentNode) mask.parentNode.removeChild(mask); renderList(); renderTicks(); };
        mask.querySelector('.cgm-mask').addEventListener('click', closeMe);
        mask.querySelector('[data-close]').addEventListener('click', closeMe);

        var body = mask.querySelector('#avsBody');

        /* 2026-12-03 \u8001\u677f\u8981\u6c42\uff1a\u8bf4\u8bdd\u4eba\u5f39\u7a97\u9876\u90e8\u52a0\u300c\u9009\u62e9\u89d2\u8272\u5361\u7ec4\u300d\uff0c
         * \u5148\u9009\u5361\u7ec4\u518d\u7ed1\u8bf4\u8bdd\u4eba\u3002\u56e0\u4e3a\u5361\u7ec4\u662f\u6574\u5c40\u7684\u3001\u5de5\u7a0b\u53ef\u80fd\u6ca1\u5173\u8054\uff0c
         * \u5728\u8fd9\u91cc\u9009\u6bd4\u8ba9\u8001\u677f\u53bb\u300c\ud83c\udfad \u89d2\u8272\u5361\u300d\u91cc\u7ed5\u4e00\u5708\u76f4\u63a5\u3002 */
        var grpBar = el('div');
        grpBar.style.cssText = 'margin-bottom:12px;padding-bottom:12px;border-bottom:1px solid rgba(255,255,255,.1)';
        body.appendChild(grpBar);

        function paintGroupBar() {
            grpBar.innerHTML = '';
            var groups = [];
            try { groups = (window.CCG && window.CCG.list) ? window.CCG.list() : []; } catch (e0) { groups = []; }
            var curRef = S.meta && S.meta.charGroupRef;
            /* \u5f53\u524d\u5b9e\u9645\u751f\u6548\u7684\u7ec4\uff08\u542b\u81ea\u52a8\u56de\u9000\uff09\uff0c\u7528\u4e8e\u4e0b\u62c9\u56de\u663e */
            var eff = null;
            try {
                var eg = resolveCardGroup();
                if (eg) {
                    groups.forEach(function (x) { if (x.data === eg) eff = x.id; });
                }
            } catch (e1) { }

            var lab = el('div', null, '\u89d2\u8272\u5361\u7ec4');
            lab.style.cssText = 'font-size:11px;color:#8b97ad;margin-bottom:6px';
            grpBar.appendChild(lab);

            var row = el('div');
            row.style.cssText = 'display:flex;gap:8px;align-items:center';

            var sel = document.createElement('select');
            sel.style.cssText = 'flex:1;box-sizing:border-box;background:rgba(255,255,255,.07);' +
                'color:#e6ebf2;border:1px solid rgba(255,255,255,.15);border-radius:8px;padding:8px;font-size:12px';

            if (!groups.length) {
                var o0 = document.createElement('option');
                o0.value = '';
                o0.textContent = '\uff08\u8fd8\u6ca1\u6709\u4efb\u4f55\u5361\u7ec4\uff09';
                sel.appendChild(o0);
                sel.disabled = true;
            } else {
                groups.forEach(function (g) {
                    var o = document.createElement('option');
                    o.value = g.id;
                    var n = (g.data && g.data.cards) ? g.data.cards.length : 0;
                    o.textContent = (g.name || g.id) + '\uff08' + n + ' \u4e2a\u89d2\u8272\uff09';
                    if (g.id === (curRef || eff)) o.selected = true;
                    sel.appendChild(o);
                });
            }
            row.appendChild(sel);

            var useB = el('button', 'av-top-btn av-primary', '\u7528\u8fd9\u5957');
            useB.style.flex = '0 0 auto';
            useB.addEventListener('click', function () {
                var gid = sel.value;
                if (!gid) return;
                if (gid === (S.meta && S.meta.charGroupRef)) { toast('\u5df2\u662f\u5f53\u524d\u5361\u7ec4'); return; }
                S.meta.charGroupRef = gid;
                try { L.saveMeta(S.meta); } catch (e2) { }
                dlog('speaker sheet \u5207\u5361\u7ec4 -> ' + gid);
                toast('\u5df2\u5207\u6362\u5361\u7ec4\uff1a' + (window.CCG.nameOf(gid) || ''));
                renderSheetBody();
            });
            row.appendChild(useB);
            grpBar.appendChild(row);

            var hint = el('div', null, '\u5148\u9009\u5361\u7ec4\uff0c\u518d\u7ed9\u4e0b\u9762\u7684\u8bf4\u8bdd\u4eba\u9009\u89d2\u8272');
            hint.style.cssText = 'font-size:10.5px;color:#6b7688;margin-top:6px';
            if (groups.length) grpBar.appendChild(hint);
        }

        function renderSheetBody() {
          /* \u6bcf\u6b21\u91cd\u7ed8\u90fd\u4ece\u5f53\u524d\u5361\u7ec4\u91cd\u53d6\u89d2\u8272\u2014\u2014\u5f39\u5c42\u91cc\u5207\u4e86\u5361\u7ec4\u8981\u7acb\u523b\u751f\u6548 */
          paintGroupBar();
          var holder = mask.querySelector('#avsRows');
          if (!holder) {
              holder = el('div');
              holder.id = 'avsRows';
              body.appendChild(holder);
          }
          holder.innerHTML = '';

        /* v99：目标语言 = 工程级全局设置，整页一处（老板 10:13）。
         * 打标页里区间级 target_lang 未单独设置时，回落到这个工程默认。 */
        function buildLangBar() {
            var bar = el('div');
            bar.style.cssText = 'display:flex;align-items:center;gap:8px;margin:2px 2px 10px';
            var lab = el('div', null, '\uD83C\uDF0D \u76EE\u6807\u8BED\u8A00\uFF08\u5168\u5C40\uFF09');
            lab.style.cssText = 'font-size:11px;color:#8b97ad;flex:0 0 auto';
            bar.appendChild(lab);
            var sel = document.createElement('select');
            sel.style.cssText = 'flex:1;background:rgba(255,255,255,.07);color:#e6ebf2;' +
                'border:1px solid rgba(255,255,255,.15);border-radius:8px;padding:7px;font-size:12px';
            var o0 = document.createElement('option');
            o0.value = ''; o0.textContent = '\u2014 \u672A\u8BBE\u7F6E \u2014';
            sel.appendChild(o0);
            ['\u666E\u901A\u8BDD', '\u56DB\u5DDD\u8BDD', '\u7CA4\u8BED', '\u9655\u897F\u65B9\u8A00', '\u5317\u4EAC\u8BDD', '\u4E1C\u5317\u8BDD', '\u65E5\u8BED', '\u82F1\u8BED', '\u97E9\u8BED'].forEach(function (nm) {
                var o = document.createElement('option');
                o.value = nm; o.textContent = nm;
                if ((S.meta.target_lang || '') === nm) o.selected = true;
                sel.appendChild(o);
            });
            sel.addEventListener('change', function () {
                S.meta.target_lang = sel.value || null;
                try { L.saveMeta(S.meta); } catch (eL) { }
                toast(sel.value ? ('\u76EE\u6807\u8BED\u8A00\uFF08\u5168\u5C40\uFF09\uFF1A' + sel.value) : '\u5DF2\u6E05\u9664\u5168\u5C40\u76EE\u6807\u8BED\u8A00');
            });
            bar.appendChild(sel);
            /* v117 老板 0:40：批量修改目标语言 —— 一键把全部片段的目标语言设成当前选中值 */
            var batchB = el('button', 'av-top-btn', '批量设置到全部片段');
            batchB.style.cssText = 'flex:0 0 auto;font-size:11px;padding:6px 10px';
            batchB.addEventListener('click', function () {
                var v = sel.value;
                if (!v) { toast('先在左边选好目标语言，再批量设置'); return; }
                var n = 0, rc = 0;
                try {
                    var r = L.applyTargetLangAll(S.marks, v);
                    n = r.segments; rc = r.ranges;
                } catch (eB) { dlog('batch lang FAIL ' + eB); toast('批量设置失败：' + eB, true); return; }
                if (!rc) { toast('没有可设的片段（先在打标页给片段打角色/填台词）'); return; }
                saveAll(false);
                dlog('batch target_lang[' + v + '] segments=' + n + ' ranges=' + rc);
                toast('已把 ' + n + ' 个片段（' + rc + ' 个区间）的目标语言设为「' + v + '」');
            });
            bar.appendChild(batchB);
            return bar;
        }
        holder.appendChild(buildLangBar());

        if (!rows.length) {
            holder.appendChild(el('div', 'cgm-empty',
                '\u6e05\u5355\u91cc\u4e00\u4e2a\u8bf4\u8bdd\u4eba\u90fd\u6ca1\u6709' +
                (noSpk ? '\uff08' + noSpk + ' \u6bb5\u8bf4\u8bdd\u4eba\u4e3a\u7a7a\uff09' : '') +
                '\u3002\u8bf7\u5148\u8dd1\u8bf4\u8bdd\u4eba\u805a\u7c7b\u628a\u300c\u8bf4\u8bdd\u4eba\u300d\u5217\u586b\u4e0a'));
            return;
        }

        /* 取本工程使用的卡组角色列表，供下拉选择 */
        var cards = currentCards();

        if (!cards.length) {
            /* 空态必须说清「你有没有卡组」，而不只是一句「没卡」。
             * 老板 2026-12-03：建过角色库，工程没关联，界面说「本工程还没有角色卡」。 */
            var grpN = 0, anyCards = 0;
            try {
                var gs = (window.CCG && window.CCG.list) ? window.CCG.list() : [];
                grpN = gs.length;
                gs.forEach(function (g) { anyCards += ((g.data && g.data.cards) || []).length; });
            } catch (e0) { }
            var msg = grpN > 0
                ? ('\u4f60\u6709 ' + grpN + ' \u5957\u5361\u7ec4\uff0c\u4f46\u91cc\u9762\u8fd8\u6ca1\u653e\u89d2\u8272\u3002'
                    + '\u5148\u53bb\u300c\ud83c\udfad \u89d2\u8272\u5361\u300d\u6dfb\u52a0\u51e0\u4e2a\u89d2\u8272\uff0c\u56de\u6765\u518d\u70b9\u8bf4\u8bdd\u4eba')
                : ('\u8fd8\u6ca1\u6709\u4efb\u4f55\u5361\u7ec4\u3002\u5148\u53bb\u300c\ud83c\udfad \u89d2\u8272\u5361\u300d\u65b0\u5efa\u4e00\u4e2a\u89d2\u8272\u5e93\u5e76\u6dfb\u52a0\u89d2\u8272');
            holder.appendChild(el('div', 'cgm-empty', msg));
            /* 2026-12-03\uff1a\u5149\u8bf4\u300c\u53bb\u522b\u5904\u5efa\u300d\u4e0d\u7b97\u89e3\u51b3\u3002\u7ed9\u4e00\u4e2a\u80fd\u76f4\u63a5\u70b9\u7684\u5165\u53e3\u3002 */
            var goB = el('button', 'av-top-btn av-primary', '\ud83c\udfad \u6253\u5f00\u89d2\u8272\u5361');
            goB.style.cssText = 'margin-top:10px;width:100%';
            goB.addEventListener('click', function () {
                closeMe();
                try {
                    if (window.__cardgroups && window.__cardgroups.open) window.__cardgroups.open();
                    else toast('\u8bf7\u4ece\u5f00\u59cb\u9875\u8fdb\u5165\u300c\ud83c\udfad \u89d2\u8272\u5361\u300d');
                } catch (e9) { toast('\u6253\u5f00\u89d2\u8272\u5361\u5931\u8d25'); }
            });
            holder.appendChild(goB);
            dlog('speaker sheet \u7a7a: groups=' + grpN + ' cards=' + anyCards + ' ref=' + (S.meta && S.meta.charGroupRef ? 'yes' : 'no'));
            return;
        }

        var head = el('div');
        head.style.cssText = 'font-size:12px;color:#9aa4b6;padding:2px 2px 10px;line-height:1.5';
        head.innerHTML = '\u5171 <b>' + rows.length + '</b> \u4e2a\u8bf4\u8bdd\u4eba' +
            (noSpk ? '\uff0c\u53e6\u6709 <b>' + noSpk + '</b> \u6bb5\u8bf4\u8bdd\u4eba\u4e3a\u7a7a\uff08\u8fd9\u4e9b\u6bb5\u4e0d\u4f1a\u88ab\u6279\u91cf\u7ed1\u5b9a\uff09' : '');
        holder.appendChild(head);

        rows.forEach(function (it) {
            var row = el('div', 'avs-row');
            row.style.cssText = 'border:1px solid rgba(255,255,255,.12);border-radius:10px;padding:10px;margin-bottom:10px';

            var top = el('div');
            top.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:8px';
            var nameEl = el('div', null, it.speaker);
            nameEl.style.cssText = 'font-size:13px;color:#e6ebf2;font-weight:600';
            top.appendChild(nameEl);
            var cnt = el('div', null, it.count + ' \u6bb5');
            cnt.style.cssText = 'font-size:11px;color:#7d8698';
            top.appendChild(cnt);
            row.appendChild(top);

            var sel = document.createElement('select');
            sel.style.cssText = 'width:100%;box-sizing:border-box;margin-top:8px;background:rgba(255,255,255,.07);' +
                'color:#e6ebf2;border:1px solid rgba(255,255,255,.15);border-radius:8px;padding:8px;font-size:12px';
            var opt0 = document.createElement('option');
            opt0.value = '';
            opt0.textContent = '\u2014 \u672a\u7ed1\u5b9a \u2014';
            sel.appendChild(opt0);
            cards.forEach(function (c) {
                var o = document.createElement('option');
                o.value = c.id;
                o.textContent = c.name || c.id;
                if (it.card && it.card.cardId === c.id) o.selected = true;
                sel.appendChild(o);
            });
            row.appendChild(sel);

            var btnRow = el('div');
            btnRow.style.cssText = 'display:flex;gap:8px;margin-top:8px';
            var applyB = el('button', 'av-top-btn av-primary', '\u5e94\u7528');
            applyB.style.flex = '1';
            var restoreB = el('button', 'av-top-btn', '\u8fd8\u539f');
            restoreB.style.flex = '1';
            /* 2026-12-03 \u8001\u677f\uff1a\u8fd8\u539f\u53f3\u8fb9\u8981\u4e00\u4e2a\u300c\u6bb5\u5217\u8868\u300d\u6309\u94ae\uff0c
             * \u70b9\u5f00\u80fd\u770b\u6e05\u8fd9\u4e2a\u8bf4\u8bdd\u4eba\u5230\u5e95\u662f\u54ea\u51e0\u6bb5\u3001\u5404\u7ed1\u4e86\u8c01\u3002 */
            var segListB = el('button', 'av-top-btn', '\u6bb5\u5217\u8868');
            segListB.style.flex = '1';

            applyB.addEventListener('click', function () {
                var cid = sel.value;
                if (!cid) { toast('\u5148\u9009\u4e00\u4e2a\u89d2\u8272'); return; }
                var card = null;
                cards.forEach(function (c) { if (c.id === cid) card = c; });
                if (!card) { toast('\u89d2\u8272\u5361\u5df2\u4e0d\u5b58\u5728\uff0c\u8bf7\u91cd\u65b0\u9009'); return; }
                doApplySpeaker(it, card, sel, closeMe);
            });
            restoreB.addEventListener('click', function () {
                var tgt = restoreTarget(it);
                if (!tgt) { toast('\u8fd9\u4e2a\u8bf4\u8bdd\u4eba\u7684\u6bb5\u4e0a\u6ca1\u6709\u53ef\u8fd8\u539f\u7684\u89d2\u8272'); return; }
                doRestoreSpeaker(it, tgt, closeMe);
            });

            segListB.addEventListener('click', function () { openSegListSheet(it); });
            btnRow.appendChild(applyB);
            btnRow.appendChild(restoreB);
            btnRow.appendChild(segListB);
            row.appendChild(btnRow);

            /* 状态显示必须以 marks 为准。
             * map 是 App 本地 localStorage，不随打标包走；PC 侧重映射后重载，
             * marks 里还绑着卡，map 却已经不认识这个工程了。
             * 以 map 为准会让界面说「未绑定」而数据里实际绑着——
             * 那不只是显示错，还会让「还原」按钮变成死的。 */
            /* v99：目标语言是工程级全局设置，不再放每个说话人行里（老板 10:13），
             * 统一放列表顶部一处（见 renderSheetBody 顶部的 buildLangBar()）。 */

            var bound = boundInfo(it);
            if (bound.n > 0) {
                var st = el('div', null, '\u5f53\u524d\u5df2\u7ed1\uff1a' + (bound.name || bound.cardId) +
                    '\uff08' + bound.n + '/' + it.segs.length + ' \u6bb5\uff09');
                st.style.cssText = 'font-size:11px;color:#9d8fff;margin-top:6px';
                row.appendChild(st);
                /* 手改过某段导致与 map 不一致时告知，不静默 */
                if (bound.other > 0) {
                    var mix = el('div', null, '\u5176\u4f59 ' + bound.other + ' \u6bb5\u5df2\u6539\u6210\u5176\u4ed6\u89d2\u8272\u6216\u6e05\u7a7a');
                    mix.style.cssText = 'font-size:11px;color:#ffd37a;margin-top:4px';
                    row.appendChild(mix);
                }
            }
            holder.appendChild(row);
        });
        }   /* renderSheetBody 结束 */

        renderSheetBody();   /* 首帧：先画卡组栏，再画说话人行 */
    }   /* openSpeakerSheet 结束 */

    /* ---------- 状态反查（QA 2026-12-03 P1）----------
     *
     * QA 报：segsBoundTo 写完没人调，而「还原」实际依赖 map。
     * 但 map 是 App 本地键，不随打标包走。PC 侧重映射后重载，
     * marks 里还绑着卡，map 却已经不认识这个工程了——
     * 界面说「未绑定」、「还原」按钮是死的。数据完好，界面说没有。
     *
     * 修法：一切以 marks 为准，map 只在名字没地方查时当副本。
     */

    /* 这个说话人的段上现在实际绑着什么。多数派那个 cardId 就是「当前已绑」。 */
    function boundInfo(it) {
        var tally = {};
        (it.segs || []).forEach(function (seg) {
            /* v94：按区间取，不再读 chars[]。一个区间一个人，
             * 所以这里统计的是「段内区间数」，不再可能出现一段两人。 */
            var list = L.segRangeList(S.marks, seg, segDurOf(seg));
            list.forEach(function (r) {
                if (!r || !r.cardId) return;
                tally[r.cardId] = (tally[r.cardId] || 0) + 1;
            });
        });
        var bestId = null, bestN = -1;
        Object.keys(tally).forEach(function (id) {
            if (tally[id] > bestN) { bestN = tally[id]; bestId = id; }
        });
        if (!bestId || bestN <= 0) return { n: 0, other: 0, cardId: null, name: '' };
        var name = '';
        if (it.card && it.card.cardId === bestId) name = it.card.name;
        if (!name) {
            currentCards().forEach(function (c) { if (c.id === bestId) name = c.name; });
        }
        return { n: bestN, other: it.segs.length - bestN, cardId: bestId, name: name };
    }

    /* 还原用哪张卡做匹配依据：优先 marks 里实际多数派，其次 map，都没有返回 null */
    function restoreTarget(it) {
        var b = boundInfo(it);
        if (b.n > 0) return { cardId: b.cardId, name: b.name || '' };
        if (it.card && it.card.cardId) return { cardId: it.card.cardId, name: it.card.name || '' };
        return null;
    }

    /* 会被 apply 压掉的多角色段数。只用于确认框文案。 */
    /* v94：段内出现「多个不同角色」才算多角色段（区间模型下这就是分割点两侧不同人）。
     * 同一个人占两个区间不算——那只是切开了，人没变。 */
    function countMultiCardSegs(segs) {
        var n = 0;
        (segs || []).forEach(function (seg) {
            var ids = {};
            L.segRangeList(S.marks, seg, segDurOf(seg)).forEach(function (r) {
                if (r && r.cardId) ids[r.cardId] = 1;
            });
            if (Object.keys(ids).length > 1) n++;
        });
        return n;
    }

    /* 段的时长（优先取锚点，其次当前片段的实际时长） */
    function segDurOf(seg) {
        var ax = (S.meta.segAnchors || {})[seg];
        if (ax && ax.duration != null) return ax.duration;
        var f = (S.files || []).filter(function (x) { return x.label === seg; })[0];
        if (f && f.dur != null) return f.dur;
        return curSeg() === seg ? curDur() : null;
    }

    /*
     * 解析本工程应用哪套卡组（2026-12-03）
     *
     * 老板报「还是没有角色信息」：他建过角色库，但工程没关联 charGroupRef，
     * 旧逻辑直接回退到本工程旧键（空），界面说「还没有角色卡」——
     * 全局明明有卡，界面说没有。与上一轮 spkmap 同类：读错了源。
     *
     * 按可靠性依次：指定的组 → 全局唯一非空组 → 本工程旧键。
     * 选中后顺手写回 charGroupRef，下次就不用猜了。
     */
    function resolveCardGroup() {
        try {
            if (!window.CCG) return null;
            var ref = S.meta && S.meta.charGroupRef;
            if (ref) {
                var g = window.CCG.get(ref);
                if (g) return g;
            }
            var groups = window.CCG.list() || [];
            var nonEmpty = groups.filter(function (x) {
                return x && x.data && x.data.cards && x.data.cards.length > 0;
            });
            /* 2026-12-03（老板真机 groups=2：一套空 + 一套有角色）：
             * 只要存在非空卡组就必须用上，不能因为"不止一套"就返回 null 装作没有。
             * 多套时取角色最多的那套做默认，并写回 charGroupRef——
             * 不写回的话弹层显示"未绑定"，老板就会以为又一次没识别到。
             * 真正的最终选择权仍留在弹层的「角色卡组」下拉里。 */
            if (nonEmpty.length > 0) {
                var pick = nonEmpty[0];
                for (var gi = 1; gi < nonEmpty.length; gi++) {
                    if ((nonEmpty[gi].data.cards || []).length > (pick.data.cards || []).length) pick = nonEmpty[gi];
                }
                if (S.meta) {
                    S.meta.charGroupRef = pick.id;
                    try { L.saveMeta(S.meta); } catch (e1) { }
                    dlog('charGroup 自动关联：' + (pick.name || pick.id) +
                        '（' + nonEmpty.length + ' 套非空组，取角色最多，原未指定）');
                }
                return pick.data;
            }
            return null;
        } catch (e) { return null; }
    }

    function currentCards() {
        try {
            var g = resolveCardGroup();
            if (g && g.cards) return g.cards;
            return (L.loadChars(S.project) || {}).cards || [];
        } catch (e) { return []; }
    }

    function doApplySpeaker(it, card, sel, closeMe) {
        var n = it.count;
        /* QA 2026-12-03 P2：多角色段会被压成单个，确认框必须把后果说出来。
         * 尤其因为 restore 特意保护多角色段，apply 却会把它抹掉——
         * 两个动作对同一结构相反策略，界面不说明，用户会觉得「刚加的角色被吃了」。 */
        var multi = countMultiCardSegs(it.segs);
        var warn = '\n\n\u5df2\u6709\u6807\u6ce8\u7684\u6bb5\u4f1a\u88ab\u8986\u76d6';
        if (multi > 0) warn = '\n\n\u5176\u4e2d ' + multi + ' \u6bb5\u5df2\u6709\u591a\u89d2\u8272\u6807\u6ce8\uff0c\u5c06\u88ab\u8986\u76d6\u4e3a\u5355\u4e2a\u89d2\u8272';
        if (!confirm('\u5c06\u628a \u300c' + it.speaker + '\u300d\u7684 ' + n + ' \u6bb5\u5168\u90e8\u6807\u4e3a\n\u300c' + (card.name || card.cardId) + '\u300d' + warn + '\uff0c\u786e\u8ba4\uff1f')) return;
        var r = L.applySpeaker(S.marks, S.meta.segAnchors || {}, it.segs, {
            cardId: card.id, name: card.name,
            global_desc: card.global_desc || card.orig_char_desc || '',
            prompt_extend: card.prompt_extend || ''
        });
        var map = L.loadSpeakerMap(S.project);
        map[it.speaker] = {
            cardId: card.id, name: card.name || '',
            global_desc: card.global_desc || card.orig_char_desc || '',
            prompt_extend: card.prompt_extend || ''
        };
        L.saveSpeakerMap(S.project, map);
        saveAll(false);
        renderList(); renderTicks();
        dlog('speaker bind ' + it.speaker + ' -> ' + card.name + ' changed=' + r.changed +
            ' created=' + r.created + ' replaced=' + r.replaced + ' skipped=' + r.skipped);
        toast('\u5df2\u7ed1\u5b9a ' + it.speaker + ' \u2192 ' + (card.name || card.id) +
            '\uff08\u65b0\u5efa ' + r.created + '\uff0c\u8986\u76d6 ' + r.replaced + '\uff09');
        closeMe();
    }

    /* 2026-12-03 \u8001\u677f\uff1a\u8bf4\u8bdd\u4eba\u5361\u300c\u6bb5\u5217\u8868\u300d\u3002
     * \u53ea\u8bfb\u3002\u56de\u7b54\u4e00\u4e2a\u95ee\u9898\uff1a\u8fd9\u4e2a\u8bf4\u8bdd\u4eba\u5230\u5e95\u5305\u542b\u54ea\u51e0\u6bb5\uff0c\u6bcf\u6bb5\u73b0\u5728\u6302\u7684\u662f\u8c01\u3002
     * \u987a\u4fbf\u628a\u300c\u5df2\u5207\u5272\u300d\u300c\u5df2\u5e76\u5165\u524d\u6bb5\u300d\u4e5f\u6807\u51fa\u6765\u2014\u2014\u8fd9\u4e24\u79cd\u72b6\u6001\u76f4\u63a5\u5f71\u54cd
     * \u80fd\u4e0d\u80fd\u6253\u6807\uff0c\u8001\u677f\u770b\u5217\u8868\u65f6\u5c31\u80fd\u4e00\u773c\u53d1\u73b0\u5f02\u5e38\u6bb5\u3002 */
    /* v95：段列表点击播放。切到目标段 → 没解码过就取流解码 → 从区间起点播。
     * 只有 Play/Stop 有用户意图，Stop 仅在换段时用于打断上一段。 */
    function playSegRange(idx, atSec, endSec) {
        var f = S.files && S.files[idx];
        if (!f) { toast('找不到这一段'); return; }
        if (S.meta.mode !== 'audio') return;
        if (idx !== S.cur) {
            AU.stop();
            S.cur = idx;
            try { renderList(); } catch (e0) { }
        }
        var go = function () {
            try { AU.seek(atSec); } catch (e1) { }
            AU.play();
            toast('\u25B6 \u64AD\u653E ' + f.label + ' @ ' + fmt2(atSec) + 's' +
                (endSec != null ? ' \uFF08\u5230 ' + fmt2(endSec) + 's \u505C\uFF09' : ''));
        };
        if (AU.currentName() === f.name && AU.hasBuffer()) { go(); return; }
        if (S.serverPort <= 0) { toast('音频服务未就绪'); return; }
        if (vizBusy) { toast('正在解码上一条，稍等'); return; }
        vizBusy = f.name;
        toast('解码中\u2026');
        var url = 'http://127.0.0.1:' + S.serverPort + '/' + encodeURIComponent(f.name);
        fetch(url).then(function (r) {
            if (!r.ok) throw new Error('HTTP ' + r.status);
            return r.arrayBuffer();
        }).then(function (buf) {
            return window.AudioViz.decodeMono(buf);
        }).then(function (res) {
            if (vizBusy === f.name) vizBusy = null;
            if (!res.mono.length) throw new Error('解码为空');
            var prep = window.AudioViz.prepare(res.mono, res.sr, {});
            vizCache[f.name] = { mono: res.mono, sr: res.sr, dur: res.dur, segs: prep.segs, scene: prep };
            vizKeys.push(f.name);
            while (vizKeys.length > 3) { var oldK = vizKeys.shift(); delete vizCache[oldK]; }
            if (S.files[S.cur] && S.files[S.cur].name === f.name) apLoad(f.name);
            go();
        }).catch(function (e2) {
            if (vizBusy === f.name) vizBusy = null;
            dlog('segList play ERR ' + (e2 && e2.message || e2));
            toast('播放失败：' + (e2 && e2.message || e2));
        });
    }

    function openSegListSheet(it) {
        var fileOf = {};
        (S.files || []).forEach(function (f) { fileOf[f.label] = f; });

        var mask = el('div', 'cgm-sheet open');
        mask.innerHTML =
            '<div class="cgm-mask"></div>' +
            '<div class="cgm-card" style="max-height:86vh;overflow:auto">' +
            '<div class="cgm-grab"></div>' +
            '<div class="cgm-head"><div class="ttl">' + it.speaker + ' \u00b7 \u6bb5\u5217\u8868</div>' +
            '<button class="cgm-x" data-close>\u2715</button></div>' +
            '<div class="cgm-body"><div id="avsegList"></div></div></div>';
        document.body.appendChild(mask);
        var closeMe = function () { if (mask.parentNode) mask.parentNode.removeChild(mask); };
        mask.querySelector('.cgm-mask').addEventListener('click', closeMe);
        mask.querySelector('[data-close]').addEventListener('click', closeMe);

        var body = mask.querySelector('#avsegList');
        body.style.paddingTop = '12px';

        var head = el('div', null, '\u5171 ' + it.segs.length + ' \u6bb5');
        head.style.cssText = 'font-size:12px;color:#9aa4b6;padding:2px 2px 10px';
        body.appendChild(head);

        it.segs.forEach(function (seg, idx) {
            var f = fileOf[seg];
            /* v94：按区间展示。一段被切开就是几行，每行独立角色，
             * 不再把段当成「一个角色位置」糊在一起。 */
            var durS = segDurOf(seg);
            var rgs = L.segRanges(S.marks, seg, durS);
            var assigned = L.segRangeList(S.marks, seg, durS);
            var byAt = {};
            assigned.forEach(function (r) { byAt[rangeKey(r.at)] = r; });
            var names = assigned.map(function (c) { return c.name || c.cardId; });

            /* v95：老板要「点一下就能听」，光看时间猜不出是谁在说话。
             * 这里只负责记住点位；真正的取流/解码/播放统一走 playSegRange，
             * 它内部会切 S.cur、按需解码进 vizCache 再播 —— 段列表本身不碰音频管线。 */
            var playClicks = [];

            var box = el('div');
            box.style.cssText = 'border:1px solid rgba(255,255,255,.12);border-radius:10px;' +
                'padding:9px 10px;margin-bottom:8px';

            var l1 = el('div');
            l1.style.cssText = 'display:flex;align-items:center;gap:8px';

            var noEl = el('div', null, seg);
            noEl.style.cssText = 'font-size:12px;font-weight:600;color:#9fb6d8;' +
                'background:rgba(60,90,140,.25);border-radius:6px;padding:2px 7px;flex:0 0 auto';
            l1.appendChild(noEl);

            var nm = el('div', null, f ? f.name : '\uff08\u672a\u627e\u5230\u6587\u4ef6\uff09');
            nm.style.cssText = 'font-size:12px;color:#ddd;flex:1;min-width:0;overflow:hidden;' +
                'text-overflow:ellipsis;white-space:nowrap';
            l1.appendChild(nm);

            /* 状态角标：分割点 / 并入前段 / 无标签 */
            var nSplit = countSplits(seg);
            if (nSplit) {
                var bs = el('div', null, '\u2702 ' + nSplit);
                bs.style.cssText = 'font-size:10px;color:#9be29b;background:rgba(50,140,70,.3);' +
                    'border-radius:5px;padding:2px 5px;flex:0 0 auto';
                l1.appendChild(bs);
            }
            if (hasMerge(seg)) {
                var bm = el('div', null, '\u2934 \u5e76\u5165\u524d\u6bb5');
                bm.style.cssText = 'font-size:10px;color:#ffd37a;background:rgba(180,130,40,.3);' +
                    'border-radius:5px;padding:2px 5px;flex:0 0 auto';
                l1.appendChild(bm);
            }
            box.appendChild(l1);

            /* 区间明细：每个区间一行（无分割点时就一行「整段」） */
            /* v95：区间行可点播 —— ▶ + 时间 + 角色。播放统一走 playSegRange。 */
            rgs.forEach(function (r) {
                var at = rangeKey(r.at);
                var hit = byAt[at];
                var rowR = el('div');
                rowR.style.cssText = 'display:flex;align-items:center;gap:8px;margin-top:5px;font-size:11px;' +
                    'cursor:pointer;padding:3px 4px;border-radius:6px';
                var tR = el('div', null, '\u25B6 ' + fmt2(r.start) + 's' +
                    (r.end != null && isFinite(r.end) ? ' \u2013 ' + fmt2(r.end) + 's' : ' \u2013 \u7ED3\u5C3E'));
                tR.style.cssText = 'color:#8b97ad;flex:0 0 auto';
                rowR.appendChild(tR);
                /* v97：合并段头部区间归上一段，不可播放不可打标（与打标页口径一致） */
                var headBlocked = hasMerge(seg) && Number(at) <= 1e-6;
                var wR = el('div', null, headBlocked ? '\u5f52\u4e0a\u4e00\u6bb5\uff08\u4e0d\u6253\u6807\uff09'
                    : (hit && hit.name ? (hit.name) : '\u672a\u6253\u6807'));
                wR.style.cssText = 'margin-left:auto;' +
                    (headBlocked ? 'color:#ffd37a' : (hit && hit.name ? 'color:#9d8fff' : 'color:#6b7688'));
                rowR.appendChild(wR);
                var atNum = Number(at);
                var endNum = (r.end != null && isFinite(r.end)) ? Number(r.end) : null;
                if (!headBlocked) {
                    rowR.addEventListener('click', function () { playSegRange(idx, atNum, endNum); });
                    playClicks.push(true);
                } else {
                    rowR.style.opacity = '.55';
                    rowR.style.cursor = 'not-allowed';
                }
                box.appendChild(rowR);
            });

            body.appendChild(box);
        });

        var foot = el('div', null, '\u8fd9\u91cc\u53ea\u770b\u4e0d\u6539\u3002\u8981\u6539\u67d0\u4e00\u6bb5\uff0c\u56de\u6bb5\u5217\u8868\u70b9\u5f00\u90a3\u4e00\u6bb5\u91cd\u65b0\u6253\u6807\u3002');
        foot.style.cssText = 'font-size:10.5px;color:#6b7688;padding:4px 2px 2px;line-height:1.6';
        body.appendChild(foot);
    }

    function doRestoreSpeaker(it, card, closeMe) {
        var r = L.restoreSpeaker(S.marks, S.meta.segAnchors || {}, it.segs, card);
        var map = L.loadSpeakerMap(S.project);
        delete map[it.speaker];
        L.saveSpeakerMap(S.project, map);
        saveAll(false);
        renderList(); renderTicks();
        dlog('speaker restore ' + it.speaker + ' restored=' + r.restored + ' kept=' + r.kept);
        toast('\u5df2\u8fd8\u539f ' + r.restored + ' \u6bb5' +
            (r.kept ? '\uff0c' + r.kept + ' \u6bb5\u56e0\u4e3a\u8fd8\u6709\u5176\u4ed6\u89d2\u8272\u672a\u52a8' : ''));
        closeMe();
    }

    /* v58：卡组选择弹层（列出全局卡组，点选切换） */
    function openGroupPicker() {
        /* v59 r3：选库 sheet——列出全局卡组，使用中标 ✓，点选切换（缺角色警告）。 */
        if (!window.CCG) { toast('卡组模块未加载', true); return; }
        var mask = el('div', 'cgm-sheet open');
        mask.innerHTML =
            '<div class="cgm-mask"></div>' +
            '<div class="cgm-card">' +
            '<div class="cgm-grab"></div>' +
            '<div class="cgm-head"><div class="ttl">选择角色库（当前工程使用）</div><button class="cgm-x" data-close>✕</button></div>' +
            '<div class="cgm-body"><div id="avpList"></div></div>' +
            '</div></div>';
        document.body.appendChild(mask);
        var closeMe = function () { if (mask.parentNode) mask.parentNode.removeChild(mask); };
        mask.querySelector('.cgm-mask').addEventListener('click', closeMe);
        mask.querySelector('[data-close]').addEventListener('click', closeMe);
        var v = mask.querySelector('#avpList');
        var groups = window.CCG.list();
        if (!groups.length) v.appendChild(el('div', 'cgm-empty', '暂无全局卡组。去开始页「🎭 角色卡」创建，或「从工程导入」自动迁移'));
        var curRef = S.meta && S.meta.charGroupRef;
        groups.forEach(function (g) {
            var it = el('div', 'cg-item');
            if (g.id === curRef) it.style.cssText = 'border-color:#7c6cf0;background:rgba(124,108,240,.08)';
            it.appendChild(el('div', 'cg-ico', '📚'));
            var main = el('div', 'cg-main');
            main.appendChild(el('div', 'cg-name', g.name));
            main.appendChild(el('div', 'cg-meta', '')).innerHTML = '<b>' + g.data.cards.length + '</b> 个角色';
            it.appendChild(main);
            if (g.id === curRef) {
                var b = el('span', null, '✓ 使用中');
                b.style.cssText = 'font-size:12px;color:#9d8fff';
                it.appendChild(b);
            }
            it.addEventListener('click', function () {
                if (g.id === curRef) { closeMe(); return; }
                closeMe();
                switchCharGroup(g.id);
            });
            v.appendChild(it);
        });
    }

    /* v59：卡片渲染（头像 📷/名称/标签/删除）——r3 形态 */
        /* v59：导出 zip（charcards.json + chars/*.jpg；无图退化纯 json） */
        /* v59：导入 .json / .zip 双格式（zip 里 chars/*.jpg 回填头像） */
        function markSplit() {
        if (S.cur < 0) { toast('先选择片段'); return; }
        var seg = curSeg();
        var isAudio = S.meta.mode === 'audio';
        var stepA = S.meta.stepAudio || 0.05;
        var t = curTime();
        var half = isAudio ? stepA / 2 : 0.5 / effFps();
        var hit = null;
        S.marks.marks.forEach(function (m) {
            if (m.type === 'split' && m.seg === seg && Math.abs(m.at - t) <= half + 1e-9) hit = m;
        });
        if (hit) {
            S.marks.marks.splice(S.marks.marks.indexOf(hit), 1);
            /* v94：切点没了，挂在它上面的区间角色也得跟着消失，否则导出会多出人 */
            if (isAudio) {
                var pr0 = L.pruneRanges(S.marks, seg, curDur());
                if (pr0.dropped) dlog('split: 移除切点后清理 ' + pr0.dropped + ' 个过期区间角色');
            }
            toast('已移除分割点 @' + fmt2(hit.at) + 's');
        } else if (isAudio) {
            // v46：音频按秒量化（无帧概念，fps 为空）
            var qtA = L.quantize(t, 'audio', 0, stepA);
            var rmA = 0;
            S.marks.marks.forEach(function (m) {
                if (m.type === 'multiframe_ref' && m.seg === seg && m.secs) {
                    var k = secIdx(m.secs, qtA);
                    if (k >= 0) {
                        m.secs.splice(k, 1);
                        rmA++;
                        if (!m.secs.length) S.marks.marks.splice(S.marks.marks.indexOf(m), 1);
                    }
                }
            });
            S.marks.marks.push({ id: 'm' + Date.now(), type: 'split', seg: seg, at: qtA, note: '' });
            /* F-05：切开之后已经不是原来那一段了，两段都得重新打标。
             * 只清音频的段级标签；视频的时刻级 char_ref 有帧号锚着，切开后仍然有效，不动。 */
            var clearedA = L.clearLabelsOnSplit(S.marks, seg);
            if (clearedA) {
                dlog('split: 清空段 ' + seg + ' 的 ' + clearedA.chars + ' 个角色标签（需重新打标）');
            }
            toast('✂ 分割点 @' + fmt2(qtA) + 's' +
                (rmA ? '（该时刻的多帧参考已移除）' : '') +
                (clearedA ? '｜本段已切开，请点「角色打标」分别给两个区间选人' : ''));
        } else {
            var qt = L.quantize(t, 'video', effFps(), 0);
            var qfr = L.frameAt(qt, effFps());
            // v45m：分割点与多帧点同帧互斥——该帧已被多帧参考占用时改为移除
            var removed = 0;
            S.marks.marks.forEach(function (m) {
                if (m.type === 'multiframe_ref' && m.seg === seg && m.frames && m.frames.indexOf(qfr) >= 0) {
                    m.frames.splice(m.frames.indexOf(qfr), 1);
                    removed++;
                    if (!m.frames.length) S.marks.marks.splice(S.marks.marks.indexOf(m), 1);
                }
            });
            S.marks.marks.push({ id: 'm' + Date.now(), type: 'split', seg: seg, at: qt, note: '' });
            toast(removed
                ? ('✂ 分割点 @' + fmt2(qt) + 's（帧 ' + (qfr + 1) + '，该帧的多帧参考已移除）')
                : ('✂ 分割点 @' + fmt2(qt) + 's（帧 ' + (qfr + 1) + '）'));
        }
        saveAll(false);
        renderPos();
    }

    /* v46：秒数组的容差查找（浮点量化值不能用 indexOf） */
    function secIdx(arr, v) {
        for (var i = 0; i < arr.length; i++) if (Math.abs(arr[i] - v) < 1e-6) return i;
        return -1;
    }

    function toggleMerge() {
        if (S.cur < 0) { toast('先选择片段'); return; }
        var seg = curSeg();
        var exist = L.normalizeMerge(S.marks, seg);
        if (exist) {
            S.marks.marks.splice(S.marks.marks.indexOf(exist), 1);
            if (S.meta.mode === 'audio') L.pruneRanges(S.marks, seg, segDurOf(seg));
            toast('已解除并入前段（' + seg + '）');
        } else {
            S.marks.marks.push({ id: 'm' + Date.now(), type: 'merge_prev', seg: seg, note: '' });
            /* F-06：并入前段 → 后段标签丢弃，前段标签保留。
             * 提示里必须说清丢了谁，否则用户很难意识到刚才的标注没了。 */
            var dropped = (S.meta.mode === 'audio') ? L.dropLabelsOnMerge(S.marks, seg) : null;
            toast('⤴ ' + seg + ' 并入前段' +
                (dropped ? '｜本段角色标签已丢弃（' + (dropped.names.join('、') || '无') + '），前段保留' : ''));
        }
        saveAll(false);
        renderList();
        renderBtnStates();
    }

    function toggleMulti() {
        if (S.cur < 0) { toast('先选择片段'); return; }
        var seg = curSeg();
        var isAudio = S.meta.mode === 'audio';
        var stepA = S.meta.stepAudio || 0.05;
        var f = effFps();
        var tA = curTime();
        var fr = L.frameAt(tA, f);
        var mark = null;
        if (isAudio) {
            /* v46：音频多帧点 = 时刻点（按 stepAudio 量化），存 secs，不存帧号 */
            S.marks.marks.forEach(function (m) {
                if (m.type === 'multiframe_ref' && m.seg === seg) mark = m;
            });
            var qA = L.quantize(tA, 'audio', 0, stepA);
            var ateSplitA = null;
            S.marks.marks.forEach(function (m) {
                if (m.type === 'split' && m.seg === seg && Math.abs(m.at - qA) < 1e-6) ateSplitA = m;
            });
            if (ateSplitA) {
                S.marks.marks.splice(S.marks.marks.indexOf(ateSplitA), 1);
                toast('该时刻已是分割点，已移除分割点（' + fmt2(qA) + 's）');
                saveAll(false);
                renderPos();
                return;
            }
            if (!mark) {
                mark = { id: 'm' + Date.now(), type: 'multiframe_ref', seg: seg, secs: [], note: '' };
                S.marks.marks.push(mark);
            }
            if (!mark.secs) mark.secs = [];
            var kA = secIdx(mark.secs, qA);
            if (kA >= 0) {
                mark.secs.splice(kA, 1);
                toast('▦ 已移除参考点 ' + fmt2(qA) + 's（剩 ' + mark.secs.length + '）');
                if (!mark.secs.length) S.marks.marks.splice(S.marks.marks.indexOf(mark), 1);
            } else {
                mark.secs.push(qA);
                mark.secs.sort(function (a, b) { return a - b; });
                toast('▦ 参考点 ' + fmt2(qA) + 's（共 ' + mark.secs.length + ' 个）');
            }
            saveAll(false);
            renderPos();
            return;
        }
        S.marks.marks.forEach(function (m) {
            if (m.type === 'multiframe_ref' && m.seg === seg) mark = m;
        });
        if (!mark) {
            mark = { id: 'm' + Date.now(), type: 'multiframe_ref', seg: seg, frames: [], note: '' };
            S.marks.marks.push(mark);
        }
        // v45m：多帧点与分割点同帧互斥——该帧已有分割点时先移除分割点
        var ateSplit = null;
        S.marks.marks.forEach(function (m) {
            if (m.type === 'split' && m.seg === seg && L.frameAt(m.at, f) === fr) ateSplit = m;
        });
        if (ateSplit) {
            S.marks.marks.splice(S.marks.marks.indexOf(ateSplit), 1);
            toast('该帧已是分割点，已移除分割点（帧 ' + (fr + 1) + '）');
            saveAll(false);
            renderPos();
            return;
        }
        var i = mark.frames.indexOf(fr);
        if (i >= 0) {
            mark.frames.splice(i, 1);
            toast('▦ 已移除参考帧 ' + (fr + 1) + '（剩 ' + mark.frames.length + '）');
            if (!mark.frames.length) {
                S.marks.marks.splice(S.marks.marks.indexOf(mark), 1);
            }
        } else {
            mark.frames.push(fr);
            mark.frames.sort(function (a, b) { return a - b; });
            toast('▦ 参考帧 ' + (fr + 1) + '（共 ' + mark.frames.length + ' 个）');
        }
        saveAll(false);
        renderPos();
    }

    /* v142：打标页场景属性（老板 09:00 定稿）。目标帧一律用打标页已解析的 tgt，不再二次判断。
     * split/multi → 点级（_sceneSel[帧号]，v134 规则不变）；first → 段级 node._sceneSel（既有段级字段，
     * 导出写 node.scene；与 av-ui 段标记弹层里的「场景（本段）」是同一个字段，互相可见）。 */
    function tagSceneTgt(tgt) {
        var f = effFps(), mf = null, sp = null;
        if (tgt.kind === 'split') {
            S.marks.marks.forEach(function (m) { if (m.seg === tgt.seg && m.type === 'split' && L.frameAt(m.at, f) === tgt.frame) sp = m; });
        } else if (tgt.kind === 'multi') {
            S.marks.marks.forEach(function (m) { if (m.seg === tgt.seg && m.type === 'multiframe_ref' && (m.frames || []).indexOf(tgt.frame) >= 0) mf = m; });
        }
        return { mf: mf, sp: sp, first: tgt.kind === 'first' };
    }
    /* 段级节点 = type=char_ref 且无 at（与 openSegTagEditor L1388 的 x.target===seg 写法不同源，
         * 那处筛的是导出节点；marks 里段级 char_ref 的判据是「无 at」）。帧级 char_ref（带 at）绝不匹配。 */
    function tagSegNode(seg) {
        return (S.marks.marks || []).filter(function (m) { return m.type === 'char_ref' && m.seg === seg && m.at == null; })[0] || null;
    }
    function tagSceneOf(tgt) {
        var t = tagSceneTgt(tgt), key = String(tgt.frame);
        if (t.mf) return (t.mf._sceneSel && t.mf._sceneSel[key]) || '';
        if (t.sp) return (t.sp._sceneSel && t.sp._sceneSel[key]) || '';
        var segNode = tagSegNode(tgt.seg);
        return (segNode && segNode._sceneSel) || '';
    }
    function pickTagScene(tgt, pending) {
        if (!window.ASSETS_UI) { toast('资产库模块未加载', true); return Promise.resolve(pending || ''); }
        var sgId = S.meta.sceneGroupRef;
        if (!sgId) { toast('先在工程设置里绑定场景组', true); return Promise.resolve(pending || ''); }
        return window.ASSETS_UI.pickScene({ groupId: sgId, current: pending || '', allowClear: true }).then(function (r) {
            if (!r) return pending || '';
            return r.name == null ? '' : r.name;
        });
    }
    function saveTagScene(tgt, nm) {
        var t = tagSceneTgt(tgt), key = String(tgt.frame), changed = false;
        nm = nm || '';
        if (t.mf) {
            var o = (t.mf._sceneSel && t.mf._sceneSel[key]) || '';
            if (o !== nm) { if (nm) { if (!t.mf._sceneSel) t.mf._sceneSel = {}; t.mf._sceneSel[key] = nm; } else if (t.mf._sceneSel) { delete t.mf._sceneSel[key]; if (!Object.keys(t.mf._sceneSel).length) delete t.mf._sceneSel; } changed = true; }
        } else if (t.sp) {
            var o2 = (t.sp._sceneSel && t.sp._sceneSel[key]) || '';
            if (o2 !== nm) { if (nm) { if (!t.sp._sceneSel) t.sp._sceneSel = {}; t.sp._sceneSel[key] = nm; } else if (t.sp._sceneSel) { delete t.sp._sceneSel[key]; if (!Object.keys(t.sp._sceneSel).length) delete t.sp._sceneSel; } changed = true; }
        } else {
            /* 段级：与 openSegTagEditor 的 segNode 同一个节点（type=char_ref 且无 at）。
             * 这里绝不过 L.upsertSegCharRef——它会把 chars 重置成 []，抹掉该段已打的角色。 */
            var segNode = tagSegNode(tgt.seg);
            if (nm) {
                if (!segNode) { segNode = { id: 'cr-' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36), type: 'char_ref', seg: tgt.seg, chars: [] }; S.marks.marks.push(segNode); }
                if (segNode._sceneSel !== nm) { segNode._sceneSel = nm; changed = true; }
            } else if (segNode && segNode._sceneSel != null) { delete segNode._sceneSel; changed = true; }
        }
        if (changed) saveAll(false);
        dlog('tag: scene saved seg=' + tgt.seg + ' frame=' + tgt.frame + ' kind=' + tgt.kind + ' scene=' + (nm || '(none)') + ' changed=' + changed);
    }

    /* ---------- 步进 ---------- */

    function stepTime(dir) {
        if (S.cur < 0) return;
        var st;
        if (S.meta.mode === 'video') {
            st = (S.meta.stepVideo || 1) / effFps();
        } else {
            st = S.meta.stepAudio || 0.05;
        }
        var t = curTime() + dir * st;
        if (t < 0) t = 0;
        var D2 = curDur();
        if (isFinite(D2) && t > D2) t = D2;
        if (S.meta.mode === 'video') t = L.quantize(t, 'video', effFps(), 0);
        setTime(t);
        renderPos();
    }

    function renderStepBox() {
        if (S.meta.mode === 'video') stepVal.value = (S.meta.stepVideo || 1) + '帧';
        else stepVal.value = (S.meta.stepAudio || 0.05) + 's';
        renderPos();
    }

    /* ---------- 保存 / 返回 ---------- */

    function saveAll(explicit) {
        if (!S.project) return;
        try {
            L.saveMeta(S.meta);
            L.saveMarks(S.project, S.marks);
            if (explicit) toast('已保存「' + S.project + '」（' + S.marks.marks.length + ' 条标记）');
        } catch (e) {
            toast('保存失败：' + (e && e.message || e));
        }
    }

    function back() {
        dlog('back() cur=' + S.cur);
        logMediaStats('back');
        saveAll(false);
        thumbFlush();   // 退出回收已断开的容器引用；解码队列不再清空（否则残留任务白跑）
        videoThumbQueue.length = 0;   // v45w：退出同步清视频捕获队列
        /* v68：还要把「在途 + 排队 + 去重表」一起清掉。
         * 真机日志实证：返回后 94 个缩略图任务继续跑，媒体服务已停 →
         * 每个任务都刷「服务已停」「缺少 name 或媒体服务未启动」，
         * 既耗电又把日志冲爆。thumbFlush 只回收 DOM，不动任务队列。 */
        thumbJobs.length = 0;
        Object.keys(thumbPending).forEach(function (k) { delete thumbPending[k]; });
        thumbLive = 0;
        videoThumbQueue.length = 0;
        videoThumbTried = {};
        dlog('back: thumb queue cleared');
        stopServer();
        unlockOrientation();
        page.classList.remove('open');
        page.style.display = 'none';   // v45h：内联兑底样式同步隐藏
        var pj = document.getElementById('pjPage');
        if (pj) pj.classList.add('open');
        if (window.__projects && window.__projects.list) window.__projects.list();
    }

    /* ---------- 导出 ---------- */

    /* ---------- v53 M5：导出时栅格化打标遮罩 ---------- */
    /* 遍历 char_ref，把 mask==='pending:<cardId>' 的条目栅格化落盘：
     * 抽帧（原分辨率）→ __img.renderTagMaskCanvas（白区透底）→ PNG u8 →
     * putContentFile('png') → 条目 mask 改为 'masks/<target>/<frame>_<cardId>.png'
     * （zip 内路径，同时内容寻址落 files/ 备查——zip 打包用 PNG 字节直用）。
     * 返回 { pngByPath: {path: u8}, count } */
    async function resolveTagMasks() {
        var PNG_BY_PATH = {};
        var count = 0;
        var imgMod = window.__img;
        var PJ = window.__projects && window.__projects._pj ? window.__projects._pj : null;
        if (!imgMod || !imgMod.renderTagMaskCanvas) throw new Error('打标渲染模块未就绪');
        var refs = S.marks.marks.filter(function (m) { return m.type === 'char_ref'; });
        var _rt = refs.length, _rd = 0;
        var T0 = Date.now();
        var totalPng = 0, pngN = 0;
        dlog('tagmask: START refs=' + refs.length + ' fps=' + effFps());
        if (window.Prog) window.Prog.show('敷理打标遮罩…');
        for (var ri = 0; ri < refs.length; ri++) {
            var ref = refs[ri];
            var f = S.files.filter(function (x) { return x.label === ref.seg; })[0];
            if (!f) continue;
            var frame = L.frameAt(ref.at, effFps());
            /* v57：pending（本会话新打标）之外，已落盘 mask 也重新栅格化——
             * 极性 v56b 换口径后旧 PNG 全部作废；从 mask 路径解析 cardId，
             * 草稿层存在才重打（层被清的保留旧引用）。 */
            var need = (ref.chars || []).filter(function (c) {
                if (!c.mask) return false;
                var m = String(c.mask);
                if (m.indexOf('pending:') === 0) return true;
                /* 已落盘的：草稿层还在才重打（层被清的保留旧引用，防覆盖成黑图） */
                if (m.indexOf('masks/') === 0) {
                    /* v58：文件名=角色名（可含中文），卡 id 从 name 反查；找不到卡则要求任意层有笔画 */
                    var nm = m.split('/').pop().replace(/\.png$/, '');
                    var card = (curCards().cards || []).filter(function (c) { return c.name === nm || cardIdOfName(nm) === c.id; })[0];
                    var layers = card ? loadTagMaskLayers(ref, card.id) : loadTagMaskLayersAnyName(ref, nm);
                    return layers.some(function (l) { return l.strokes && l.strokes.length; });
                }
                return false;
            });
            if (!need.length) {
                dlog('tagmask: ref seg=' + ref.seg + ' frame=' + frame + ' skip (no layer with strokes)');
                _rd++;
                if (window.Prog && _rt) window.Prog.set(_rd / _rt * 0.8);
                continue;
            }
            dlog('tagmask: ref seg=' + ref.seg + ' frame=' + frame + ' file=' + f.name + ' need=' + need.length);
            var frameCanvas = await captureTagFrame(f.name, frame, effFps());
            dlog('tagmask: frame captured ' + frameCanvas.width + 'x' + frameCanvas.height +
                ' px=' + (frameCanvas.width * frameCanvas.height));
            for (var ci = 0; ci < need.length; ci++) {
                var ent = need[ci];
                var entMask = String(ent.mask);
                var cardId = entMask.indexOf('pending:') === 0
                    ? entMask.slice('pending:'.length)
                    : (cardIdOfName(ent.name) || ent.name);
                var layersForCard = loadTagMaskLayers(ref, cardId);
                var canvas = imgMod.renderTagMaskCanvas(
                    layersForCard, frameCanvas.width, frameCanvas.height, ent.name);
                /* v57c：层无笔画 → renderTagMaskCanvas 返回空白 canvas；
                 * 该条目不进 zip：已有旧引用保留，pending 引用去掉 mask 标记 */
                var layMatch = layersForCard.filter(function (l) { return l.name === ent.name; })[0];
                if (!layMatch || !layMatch.strokes.length) {
                    if (String(ent.mask).indexOf('pending:') === 0) delete ent.mask;
                    dlog('tagmask skip empty: ' + ent.name + ' @' + ref.seg);
                    continue;
                }
                var tm1 = Date.now();
                var u8 = imgMod.canvasToPngU8(canvas);
                /* v58：帧号做目录，文件名 = 纯角色名（重名不可能——同段同帧位同角色只有一层） */
                var safeName = String(ent.name).replace(/[\\/:*?"<>|\s]+/g, '_');
                var path = 'masks/' + ref.seg + '/' + frame + '/' + safeName + '.png';
                PNG_BY_PATH[path] = u8;
                ent.mask = path;
                count++;
                totalPng += u8.length; pngN++;
                dlog('tagmask: png ' + path + ' ' + canvas.width + 'x' + canvas.height +
                    ' ' + u8.length + 'B ' + (Date.now() - tm1) + 'ms total=' + (totalPng / 1048576).toFixed(2) + 'MB');
                if (window.Prog) window.Prog.set(((_rd / (_rt || 1)) * 0.8) + (count / (count + 3)) * 0.15, '遮罩 ' + count + ' 张');
                /* 内容寻址备份（导出 zip 之外的持久层，重导出不重写） */
                try {
                    var pjMod = window.__projectLogic;
                    if (pjMod && pjMod.pathsFor && pjMod.putContentFile) {
                        await pjMod.putContentFile(pjMod.pathsFor(S.project), 'png', u8);
                    }
                } catch (e2) { dlog('tagmask backup skip: ' + (e2 && e2.message || e2)); }
                releaseCanvas(canvas);
            }
            releaseCanvas(frameCanvas);
            _rd++;
            if (window.Prog && _rt) window.Prog.set((_rd / _rt) * 0.8, '遮罩 ' + count + ' 张');
            await yieldToGC();   /* 给 GC 一次机会，避免 4K canvas 堆叠 */
        }
        _rd = _rt;
        dlog('tagmask: DONE count=' + count + ' pngBytes=' + (totalPng / 1048576).toFixed(2) + 'MB' +
            ' ms=' + (Date.now() - T0));
        if (window.Prog) window.Prog.set(0.82, '遮罩 ' + count + ' 张');
        return { pngByPath: PNG_BY_PATH, count: count };
    }

    /* 读某 char_ref 某角色的 tagmask 层结构（与 img-ui loadTagStrokes 同 key 规则） */
    function loadTagMaskLayers(ref, cardId) {
        /* v60j：首次打标时 img-ui 按 seg_frame 存草稿（当时还没有 char_ref.id），
         * 确认后 char_ref.id 才生成；这里两种 key 都试，否则首次导出会漏掉遮罩。 */
        var keys = [
            'av-' + S.project + '-tagmask-' + ref.id,
            'av-' + S.project + '-tagmask-' + ref.seg + '_' + L.frameAt(ref.at, effFps())
        ];
        for (var ki = 0; ki < keys.length; ki++) {
            try {
                var raw = localStorage.getItem(keys[ki]);
                if (!raw) continue;
                var o = JSON.parse(raw);
                if (o && o.schema === 'moyutai.imgmask.v2' && Array.isArray(o.layers)) return o.layers;
            } catch (e) { /* skip */ }
        }
        return [];
    }

    /* v58：名字 → 卡 id（当前引用卡组） */
    function cardIdOfName(name) {
        var c = (curCards().cards || []).filter(function (x) { return x.name === name; })[0];
        return c ? c.id : null;
    }
    /* v58：按层名（角色名）找 tagmask 草稿（含旧 cardId 键兼容） */
    function loadTagMaskLayersAnyName(ref, name) {
        var keys = [];
        for (var i = 0; i < localStorage.length; i++) {
            var k = localStorage.key(i);
            if (k && k.indexOf('av-' + S.project + '-tagmask-') === 0) keys.push(k);
        }
        for (var j = 0; j < keys.length; j++) {
            try {
                var o = JSON.parse(localStorage.getItem(keys[j]));
                if (o && o.schema === 'moyutai.imgmask.v2' && Array.isArray(o.layers) &&
                    o.layers.some(function (l) { return l.name === name && l.strokes && l.strokes.length; })) return o.layers;
            } catch (e) { /* skip */ }
        }
        return [];
    }

    /* v61a: pack the referenced character group into the video export (reuses CC.exportPlan) */
    function dataUrlToU8(dataUrl) {
        var b64 = String(dataUrl).split(",")[1] || "";
        var bin = atob(b64);
        var u8 = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
        return u8;
    }

    function refCharNames() {
        var names = {};
        (S.marks && S.marks.marks || []).forEach(function (m) {
            if (m.type !== "char_ref") return;
            (m.chars || []).forEach(function (c) { if (c.name) names[c.name] = true; });
            /* v149 老板 12-18 21:44：音频工程的说话人是区间级（ranges[].name，说话人页选），
             * 不在顶层 chars[] 里——此前只读 chars[]，音频工程取名恒为空，角色音频一个都带不出去。 */
            (m.ranges || []).forEach(function (r) { if (r && r.name) names[r.name] = true; });
        });
        return Object.keys(names);
    }

    /* v149 老板 12-18 21:44：音频工程导出 = marks.json + 绑定角色的参考音频，仅此而已。
     * 不打角色图片、不打 charcards.json、不打场景（场景是视频工程的概念）。
     * 音频落 chars_full/<角色名>.<mp3|wav>，与 PC voice_replace.resolve_char_audio 同目录同主名，
     * 文件主名 = 角色原名原样（不是 CC.safeFileName）：PC resolve_char_audio 用 norm_text(name)
     * （仅 NFC + 去首尾空白）拼 <原名>.wav|.mp3 找文件，json 里 chars[].name 也是原名；
     * 用 safeFileName 会把空格/斜杠换成 _，PC 就找不到。只拒绝路径分隔符（防 zip slip）。 */
    function audioEntryName(name) {
        var s = String(name == null ? '' : name).replace(/^[\s\u3000]+|[\s\u3000]+$/g, '');
        return { ok: !/[\\/:*?"<>|\u0000-\u001f]/.test(s) && s !== '.' && s !== '..', name: s };
    }
    async function buildAudioEntries(names) {
        var gid = S.meta && S.meta.charGroupRef;
        if (!gid || !names.length || !window.ASSETS || !window.ASSETS.auAll) return null;
        var data = window.CCG ? window.CCG.get(gid) : null;
        if (!data || !data.cards) return null;
        var want = {};
        names.forEach(function (n) { want[n] = true; });
        var byName = {};
        data.cards.forEach(function (c) { if (want[c.name]) byName[c.name] = c.id; });
        if (!Object.keys(byName).length) return null;
        var aus = await window.ASSETS.auAll(gid);
        /* 当前组的角色缺音频时，查找本机其他卡组唯一的同名角色音频。
         * 不改工程绑定；多来源同名则拒绝自动取用。 */
        var alt = {};
        var unresolved = Object.keys(byName).filter(function (nm) { return !aus || !aus[byName[nm]] || !aus[byName[nm]].bytes; });
        if (unresolved.length && window.CCG && window.CCG.list) {
            var other = window.CCG.list() || [];
            for (var oi = 0; oi < other.length; oi++) {
                var og = other[oi];
                if (!og || og.id === gid || !og.data || !og.data.cards) continue;
                var matches = og.data.cards.filter(function (c) { return unresolved.indexOf(c.name) !== -1; });
                if (!matches.length) continue;
                var oa = await window.ASSETS.auAll(og.id);
                matches.forEach(function (c) {
                    if (!oa || !oa[c.id] || !oa[c.id].bytes) return;
                    if (!alt[c.name]) alt[c.name] = [];
                    alt[c.name].push({ rec: oa[c.id], group: og.name || og.id });
                });
            }
        }
        var entries = {};
        var count = 0;
        var missing = [];
        var unsafe = [];
        Object.keys(byName).forEach(function (nm) {
            var rec = aus && aus[byName[nm]];
            if (!rec || !rec.bytes) {
                var candidates = alt[nm] || [];
                if (candidates.length === 1) {
                    rec = candidates[0].rec;
                    dlog('export: audio fallback name=' + nm + ' group=' + candidates[0].group);
                } else {
                    missing.push(nm);
                    if (candidates.length > 1) dlog('export: audio ambiguous name=' + nm + ' groups=' + candidates.length);
                    return;
                }
            }
            var fn = audioEntryName(nm);
            if (!fn.ok) { unsafe.push(nm); return; }
            var ext = rec.ext || (/\.(mp3|wav)$/i.exec(rec.name || '') || [])[1] || 'mp3';
            ext = String(ext).toLowerCase().replace(/^\./, '');
            entries['chars_full/' + fn.name + '.' + ext] = new Uint8Array(rec.bytes);
            count++;
        });
        dlog('export: audio entries=' + count + ' missing=' + missing.length +
            (missing.length ? ' [' + missing.slice(0, 3).join('、') + (missing.length > 3 ? ' 等' : '') + ']' : '') +
            (unsafe.length ? ' unsafeName=' + unsafe.length : ''));
        if (unsafe.length) toast('有 ' + unsafe.length + ' 个角色名含路径字符，参考音频未打包', true);
        return { entries: entries, count: count, missing: missing, unsafe: unsafe, wanted: Object.keys(byName).length };
    }

    async function buildCharGroupEntries(names) {
        var gid = S.meta && S.meta.charGroupRef;
        if (!gid || !window.CCG || !window.CC) return null;
        var data = window.CCG.get(gid);
        if (!data || !data.cards || !data.cards.length) return null;
        var want = {};
        names.forEach(function (n) { want[n] = true; });
        var picked = data.cards.filter(function (c) { return want[c.name]; });
        if (!picked.length) return null;
        /* v69：v1 遗留的两个数组不再写（词已经在 descGroups 里），
         * 只带 schema / descGroups / cards，避免同一批词出现两份。 */
        var slim = { schema: data.schema,
            descGroups: data.descGroups || [], cards: picked };
        if (window.CGFull && window.CGFull.all) {
            try {
                var fulls = await window.CGFull.all(gid);
                slim.cards.forEach(function (c) { if (fulls[c.id]) c.imgFull = fulls[c.id]; });
            } catch (e) { dlog("export: cg fulls read ERR " + (e && e.message || e)); }
        }
        /* v62：ZIP 里已经带 chars/ 与 chars_full/ 二进制文件，charcards.json 只留路径引用。
         * v61f 的内嵌（base64）会让同一份原图在内存里存在三份，11 个角色就顶爆 WebView。 */
        var plan = window.CC.exportPlan(slim, { inline: false });
        var jsonU8 = new TextEncoder().encode(JSON.stringify(plan.json, null, 2));
        var entries = { "charcards.json": jsonU8 };
        plan.images.forEach(function (im) { entries[im.file] = dataUrlToU8(im.dataUrl); });
        dlog('export: chargroup gid=' + gid + ' picked=' + picked.length +
            ' json=' + jsonU8.length + 'B imgs=' + plan.images.length +
            ' imgBytes=' + plan.images.reduce(function (n, x) { return n + String(x.dataUrl).length; }, 0));
        return { entries: entries, count: picked.length };
    }

    /* v62：等待原生把这条日志写进文件再继续。闪退前必须落盘，否则等于没打。 */
    function dlogAw(msg) {
        try {
            var cap = window.Capacitor;
            var p = cap && cap.Plugins && cap.Plugins.DebugLog;
            if (!p || !p.append) return Promise.resolve();
            var r = p.append({ text: '[av] ' + msg });
            if (r && r.then) return r.catch(function () { });
        } catch (e) { }
        return Promise.resolve();
    }

    /* v62：可用内存快照（Chrome 专有，真机 WebView 有） */
    function memInfo() {
        try {
            var m = performance && performance.memory;
            if (!m) return 'mem=?';
            return 'used=' + (m.usedJSHeapSize / 1048576).toFixed(1) + 'MB/' +
                (m.jsHeapSizeLimit / 1048576).toFixed(1) + 'MB';
        } catch (e) { return 'mem=?'; }
    }

    /* v62：canvas backing store 归零 = 立刻还给浏览器，比等 GC 可靠 */
    function releaseCanvas(c) {
        try { if (c) { c.width = 0; c.height = 0; } } catch (e) { }
    }
    function yieldToGC() {
        return new Promise(function (r) { setTimeout(r, 0); });
    }

    /* v62：导出全程打点。真机闪退时进程被直接杀掉，这是唯一能留下痕迹的地方——
     * 每阶段都记「开始 + 字节数 + 耗时」，下次再崩就能看出死在哪一步。
     * 内存红线（WebView 单进程）：zip 字节 × 2（打包 + base64） + 条目字节，别叠第三份。 */
    function mb(n) { return (n / 1048576).toFixed(2) + 'MB'; }
    function u8ToB64Chunked(u8) {
        var out = '', CH = 8192;
        for (var i = 0; i < u8.length; i += CH) {
            out += String.fromCharCode.apply(null, u8.subarray(i, i + CH));
        }
        return btoa(out);
    }

    async function exportJson() {
        if (!S.project) return;
        var T0 = Date.now();
        var mark = function (stage, extra) {
            return dlogAw('export: ' + stage + ' +' + (Date.now() - T0) + 'ms ' + memInfo() + (extra ? ' ' + extra : ''));
        };
        _cfChain = Promise.resolve();
        await dlogAw('export: START project=' + S.project + ' marks=' + S.marks.marks.length +
            ' files=' + S.files.length + ' mode=' + (S.meta && S.meta.mode) +
            ' charGroupRef=' + (S.meta && S.meta.charGroupRef ? 'yes' : 'no') + ' ' + memInfo() +
            ' fflate=' + (window.fflate ? 'yes' : 'no'));
        toast('正在整理打标遮罩…');
        var resolved;
        try {
            resolved = await resolveTagMasks();
        } catch (e) {
            dlog('export: resolveTagMasks ERR ' + (e && (e.stack || e.message) || e));
            if (window.Prog) window.Prog.hide();
            toast('遮罩整理失败：' + (e && e.message || e), true);
            return;
        }
        await mark('masks ready', 'count=' + resolved.count + ' paths=' + Object.keys(resolved.pngByPath).length);
        _cfReleaseVideo();   /* v62：遮罩抽帧结束就放掉解码器，别和后面的 zip 抢内存 */
        var json = L.buildExport(S.meta, S.marks, S.files);
        var text = JSON.stringify(json, null, 2);
        await mark('marks.json built', mb(text.length));
        var sp = savePlug();
        if (window.Prog) window.Prog.show('导出打标包…');
        var refNames = refCharNames();
        var isAudioMode = !!(S.meta && S.meta.mode === 'audio');
        var groupPack = null;
        var audioPack = null;
        if (isAudioMode) {
            /* v149 老板 12-18 21:44：音频工程只带角色音频，不打角色图片/卡组包/场景 */
            if (refNames.length) {
                await mark('audio pack start', 'names=' + refNames.length);
                try { audioPack = await buildAudioEntries(refNames); }
                catch (eA) { dlog("export: audio pack ERR " + (eA && (eA.stack || eA.message) || eA)); }
                if (audioPack) {
                    var ae = 0;
                    Object.keys(audioPack.entries).forEach(function (k) { ae += audioPack.entries[k].length; });
                    await mark('audio pack done', 'audios=' + audioPack.count + '/' + audioPack.wanted + ' bytes=' + mb(ae));
                }
            }
        } else if (refNames.length) {
            await mark('char group pack start', 'names=' + refNames.length);
            try { groupPack = await buildCharGroupEntries(refNames); }
            catch (e) { dlog("export: chargroup pack ERR " + (e && (e.stack || e.message) || e)); }
            if (groupPack) {
                var ge = 0;
                Object.keys(groupPack.entries).forEach(function (k) { ge += groupPack.entries[k].length; });
                await mark('char group pack done', 'cards=' + groupPack.count + ' entries=' + Object.keys(groupPack.entries).length + ' bytes=' + mb(ge));
            }
        }
        var maskCount = resolved.count;
        /* v139 ③：场景打包（老板 22:47：视频导出没带场景）——工程设置里绑了场景组就随包带出
         * scenes.json + scenes/<名>.<ext>，与 3D 导出（projects-ui F-09）同构。读不到不阻塞导出。 */
        var scenePack = null;
        /* v149：仅视频工程。音频工程没有场景概念（老板 12-18 21:44），meta 残留 sceneGroupRef 也不打。 */
        if (!isAudioMode && S.meta && S.meta.sceneGroupRef && window.ASSETS && window.ASSETS.sceneExportPlan) {
            try {
                var _sp = await window.ASSETS.sceneExportPlan(S.meta.sceneGroupRef);
                if (_sp && _sp.ok && _sp.images && _sp.images.length) scenePack = _sp;
                dlog('export: scene pack gid=' + S.meta.sceneGroupRef + ' imgs=' + (_sp && _sp.images ? _sp.images.length : 0));
            } catch (eSp) { dlog('export: scene pack ERR ' + (eSp && eSp.message || eSp)); }
        }
        /* 音频工程不允许静默降级成裸 JSON：本机缺音频或多组同名歧义时，提示修复绑定。 */
        if (isAudioMode && (!refNames.length || !audioPack || audioPack.count !== refNames.length || audioPack.unsafe.length)) {
            dlog('export: audio blocked missing=' + (audioPack ? audioPack.missing.join('、') : refNames.join('、')) +
                ' unsafe=' + (audioPack ? audioPack.unsafe.join('、') : '') + ' names=' + refNames.length);
            if (window.Prog) window.Prog.hide();
            toast('音频导出已停止：角色或参考音频缺失/名字不合法。请在角色卡库确认音频及工程绑定的卡组，再重试', true);
            return;
        }
        var needZip = maskCount > 0 || !!groupPack || !!scenePack || !!(audioPack && audioPack.count);
        if (window.Prog) window.Prog.set(0.86, groupPack ? ('卡组 ' + groupPack.count + ' 角色')
            : (audioPack ? ('音频 ' + audioPack.count + ' 条') : '编码　'));
        /* F-12：导出文件名按模式区分（音频 marks-audio-，视频 marks-），互不覆盖 */
        var name = 'marks-' + (S.meta && S.meta.mode === 'audio' ? 'audio-' : '') +
            S.project.replace(/[\\/:*?"<>|]/g, '_') + '-' +
            new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14) +
            (needZip ? '.zip' : '.json');
        /* v53：有遮罩 → fflate zip（marks.json + masks/*.png）；无遮罩 → 裸 JSON（原链路） */
        if (needZip) {
            if (!window.fflate) { toast('fflate 未加载，无法打包遮罩', true); return; }
            var entries = {};
            entries[isAudioMode ? 'marks-audio.json' : 'marks.json'] = window.fflate.strToU8(text);
            Object.keys(resolved.pngByPath).forEach(function (p) { entries[p] = resolved.pngByPath[p]; });
            /* v139 ③：场景条目进包（scenes.json + scenes/），与 3D F-09 完全同构 */
            if (scenePack) {
                entries['scenes.json'] = new TextEncoder().encode(JSON.stringify(scenePack.json, null, 2));
                scenePack.images.forEach(function (im) { entries['scenes/' + im.name + '.' + im.ext] = im.u8; });
                dlog('export: scene entries=' + scenePack.images.length);
            }
            var groupCount = 0;
            if (groupPack) {
                Object.keys(groupPack.entries).forEach(function (k) { entries[k] = groupPack.entries[k]; });
                groupCount = groupPack.count;
            }
            /* v149：音频工程的角色参考音频条目（仅 chars_full/<名>.<mp3|wav>，无图片无卡组包） */
            if (audioPack) {
                Object.keys(audioPack.entries).forEach(function (k) { entries[k] = audioPack.entries[k]; });
            }
            var entBytes = 0;
            Object.keys(entries).forEach(function (k) { entBytes += entries[k].length; });
            var top = Object.keys(entries).map(function (k) { return { k: k, n: entries[k].length }; })
                .sort(function (x, y) { return y.n - x.n; }).slice(0, 5)
                .map(function (x) { return x.k + '=' + mb(x.n); });
            await mark('zip start', 'entries=' + Object.keys(entries).length + ' raw=' + mb(entBytes) + ' top=' + top.join(','));
            if (window.Prog) window.Prog.set(0.92, '厇包 zip…');
            var zipped = window.fflate.zipSync(entries, { level: 0 });  /* PNG 已压缩 */
            var zipSize = zipped.length;   /* v64：zipped 后面会置空，提示文案用这个 */
            await mark('zip done', mb(zipped.length));
            if (window.Prog) window.Prog.set(0.96, '准备分享…');
            if (window.ShareOut && sp) {
                /* v64：>500MB 且环境支持多选分享才切 450MB 分卷；否则整包单发 */
                await mark('share dispatch', mb(zipped.length) + ' threshold=' + mb(window.ShareOut.limit()) +
                    ' canSplit=' + window.ShareOut.canSplit());
                var resZip = await window.ShareOut.send({
                    bytes: zipped,
                    filename: name,
                    mime: 'application/zip',
                    onProgress: function (p, msg) {
                        if (window.Prog) window.Prog.set(0.96 + p * 0.04, msg);
                    }
                });
                entries = null; zipped = null; resolved = null;
                await mark('share ok', 'mode=' + resZip.mode + ' volumes=' + resZip.volumes);
                if (window.Prog) window.Prog.done('已导出');
                toast(resZip.volumes > 1
                    ? ('已导出 ' + resZip.volumes + ' 卷（每卷 ≤' + mb(window.ShareOut.volumeSize()) + '，需全部下载后一起解压）')
                    : (resZip.mode === 'single-oversize'
                        ? '已导出打标包（' + mb(zipSize) + '，超过传输端上限，可能发送失败）'
                        : '已导出打标包'));
            } else if (sp && sp.shareFile) {
                var zb64 = u8ToB64Chunked(zipped);
                await mark('b64 done', mb(zb64.length));
                entries = null; zipped = null; resolved = null;
                await mark('shareFile call', name);
                sp.shareFile({ data: zb64, filename: name, mime: 'application/zip' })
                    .then(function () { mark('shareFile ok'); if (window.Prog) window.Prog.done('已导出'); toast('已导出打标包'); })
                    .catch(function (e2) {
                        dlog('export: shareFile ERR ' + (e2 && (e2.message || e2) || e2));
                        if (window.Prog) window.Prog.hide();
                        toast('分享失败：' + (e2 && e2.message || e2), true);
                    });
            } else {
                var blob = new Blob([zipped], { type: 'application/zip' });
                var a = document.createElement('a');
                a.href = URL.createObjectURL(blob);
                a.download = name;
                a.click();
                setTimeout(function () { URL.revokeObjectURL(a.href); }, 3000);
                toast('打标包已下载（' + maskCount + ' 张遮罩）');
            }
            return;
        }
        if (window.Prog) window.Prog.set(0.95, '\u751f\u6210 JSON\u2026');
        if (window.ShareOut && sp) {
            /* v64：JSON 同样走 ShareOut（>500MB 且可多选分享时才分卷） */
            var textU8 = new TextEncoder().encode(text);
            await mark('share dispatch', mb(textU8.length) + ' (json) threshold=' + mb(window.ShareOut.limit()));
            var resJson = await window.ShareOut.send({
                bytes: textU8,
                filename: name,
                mime: 'application/json',
                onProgress: function (p, msg) { if (window.Prog) window.Prog.set(0.95 + p * 0.05, msg); }
            });
            await mark('share ok', 'mode=' + resJson.mode + ' volumes=' + resJson.volumes);
            if (window.Prog) window.Prog.done('已导出 JSON');
            toast(resJson.volumes > 1
                ? ('已导出 ' + resJson.volumes + ' 卷 JSON（每卷 ≤' + mb(window.ShareOut.volumeSize()) + '，需全部下载后一起解压）')
                : (resJson.mode === 'single-oversize'
                    ? '已唤起分享（JSON 超过传输端上限，可能发送失败）'
                    : '已唤起分享，把 JSON 发给音视频助手'));
        } else if (sp && sp.shareFile) {
            var b64 = btoa(unescape(encodeURIComponent(text)));
            sp.shareFile({ data: b64, filename: name, mime: 'application/json' })
                .then(function () { if (window.Prog) window.Prog.done('已导出 JSON'); toast('已唤起分享，把 JSON 发给音视频助手'); })
                .catch(function (e) { if (window.Prog) window.Prog.hide(); toast('分享失败：' + (e && e.message || e)); });
        } else {
            var blob = new Blob([text], { type: 'application/json' });
            var a = document.createElement('a');
            a.href = URL.createObjectURL(blob);
            a.download = name;
            a.click();
            setTimeout(function () { URL.revokeObjectURL(a.href); }, 3000);
            if (window.Prog) window.Prog.done('已下载 JSON');
            toast('JSON 已下载（APK 内走分享）');
        }
    }

    /* ---------- 打开工程 ---------- */

    function open(projectName) {
        try {
            dlog('build v46');   // 每次打开打版本号：日志与包版本永远对得上
        /* 2026-12-03（老板要求日志完善）：每次冷启动写一段环境摘要，
         * 排障时一眼看出「哪台机、哪一版、什么系统」。只在首次 build 写一次。 */
        if (!window.__dlogSessionDone) {
            window.__dlogSessionDone = true;
            try { if (CM.dlogSession) CM.dlogSession('boot'); } catch (e) { }
        }
            dlog('open(' + projectName + ') meta=' + (L.loadMeta(projectName) ? 'ok' : 'new') +
                ' folderUri=' + !!(L.loadMeta(projectName) && L.loadMeta(projectName).folderUri));
            build();
            bindAudioEngine();   // F-01：把 vizCache/渲染回调注入音频引擎
            S.project = projectName;
            S.meta = L.loadMeta(projectName) || L.emptyMeta(projectName, 'video');
            S.marks = L.loadMarks(projectName);
            /* v147：打开工程时检测该组图名改名，确认后批量更新默认/段/点引用。 */
            if (window.SceneRenameSync && S.meta && S.meta.mode !== 'audio') {   /* v149：仅视频工程 */
                window.SceneRenameSync.video(projectName, S.meta, S.marks, function (meta, marks) {
                    L.saveMeta(meta);
                    L.saveMarks(projectName, marks);
                }).then(function (changed) {
                    if (changed) { renderPos(); toast('已同步场景图改名引用'); }
                }).catch(function (e) { dlog('scene rename sync ERR ' + (e && e.message || e)); toast('场景引用同步失败，原标记未清除'); });
            }
            setRebuildUnknown(false);   // F-19：每次打开工程先清零，避免上个工程的提示残留
            /* 阶段 1：音频旧数据兼容——带 at 的时刻级 char_ref 归并成段级。
             * 视频侧不碰（F-17 零回归），所以只在 audio 模式下跑。 */
            if (S.meta.mode === 'audio') {
                var mig = L.migrateCharRefs(S.marks);
                if (mig.migrated || mig.dropped) {
                    dlog('charRef 迁移：段级归并 ' + mig.migrated + ' 段，丢弃同段多余 ' + mig.dropped + ' 条');
                    saveAll(false);
                    /* QA 2026-12-02：dlog 是日志不是提示。dropped > 0 说明用户的标注
                     * 真的被合并/丢弃了，真机上必须让人看得见，否则永远不知道。 */
                    if (mig.dropped > 0) {
                        toast('已把旧的时刻级标注归并为段级：' + mig.migrated + ' 段，' +
                            mig.dropped + ' 条同段重复已丢弃');
                    }
                }
            }
            S.files = [];
            S.cur = -1;
            S.fps = S.meta.fps || null;
            // v48c：缩略图默认开。旧的一次性恢复靠 thumbsRev='p1' 去重，
            // 但一旦写过 p1（含 v45m/o 误关那次），之后永远不再恢复 → 真机永久无缩略图。
            // 改为：thumbs 显式 false 但从未被用户手动关过（thumbsUserOff 无值）就恢复。
            if (S.meta.thumbs === false && !S.meta.thumbsUserOff) {
                S.meta.thumbs = true;
                saveAll(false);
                dlog('thumbs auto-restored (was off, not user-set)');
            }
            setSide(true);
            applyStageMode();   // v46：音频工程显示时频图、隐藏视频层
            renderStepBox();
            renderSideHead();
            renderList();
            renderPos();
            page.classList.add('open');
            // v45h 兑底：真机 08:56 日志 class 已加但屏幕仍是工程列表（层叠未生效）→ 内联样式强制铺满置顶
            page.style.position = 'fixed';
            page.style.inset = '0';
            page.style.zIndex = '1550';
            page.style.display = 'flex';
            emptyHint.style.display = 'none';   // v45i：样式表异常时防空态常驻，显示由下方分支显式控制
            applyLayoutGuard();     // v45i：结构布局内联兑底
            embedAvCss();   // v45i：av.css 缓存自愈
            lockLandscape();
            applySafeArea();      // #4：系统栏避让
            dlog('page open; folderUri=' + (S.meta.folderUri ? 'yes' : 'no'));
            logMediaStats('open');
            // 渲染取证：120ms 后回报计算样式（若再异常，日志直接给出层叠真相）
            setTimeout(function () {
                try {
                    var cs = getComputedStyle(page);
                    dlog('forensics display=' + cs.display + ' z=' + cs.zIndex +
                        ' rect=' + JSON.stringify(page.getBoundingClientRect()) +
                        ' top=' + JSON.stringify(topEl.getBoundingClientRect()) +
                        ' side=' + JSON.stringify(sideEl.getBoundingClientRect()) +
                        ' sheets=' + document.styleSheets.length +
                        ' bodyT=' + (getComputedStyle(document.body).transform || 'none'));
                } catch (e) { }
            }, 120);
            if (S.meta.folderUri) {
                refreshFolder().then(function () {
                    dlog('files=' + S.files.length + ' port=' + S.serverPort + ' cur=' + S.cur);
                }).catch(function (e) {
                    dlog('refresh ERR ' + (e && (e.message || e) || e));
                    emptyTitle.textContent = S.meta.folderName ? '目录「' + S.meta.folderName + '」的授权已失效，重新选一次即可' : '还没关联视频文件夹';
                    emptyHint.style.display = 'flex';
                    toast('目录授权失效或不可读：请重新选择文件夹');
                });
            } else {
                /* 修复（2026-12-03）：以前不分模式，音频工程也说「选视频文件夹」，
                 * 老板看到的就是这个。音频说音频，并且把该选哪一层说清楚。 */
                var isAudio = !!(S.meta && S.meta.mode === 'audio');
                if (S.meta.folderName) {
                    emptyTitle.textContent = '目录「' + S.meta.folderName + '」的授权已失效，重新选一次即可';
                } else {
                    emptyTitle.textContent = isAudio ? '还没关联音频文件夹' : '还没关联视频文件夹';
                }
                if (emptySub) {
                    emptySub.textContent = isAudio
                        ? '选 audio/vocals 那一层（里面是 seg001_vocals.wav 这类）；选工程根目录也行，工程会自己找 audio/'
                        : '文件列表由所选文件夹自动生成；已打的标记保存在本机不会丢';
                }
                var pickBtn = document.getElementById('avEmptyPick');
                if (pickBtn) pickBtn.textContent = isAudio ? '📂 选择音频文件夹' : '📂 选择视频文件夹';
                emptyHint.style.display = 'flex';
                dlog('empty ui shown (无关联文件夹) mode=' + (S.meta && S.meta.mode) +
                    ' hasFolderName=' + !!S.meta.folderName);
            }
        } catch (e) {
            // 静默失败终结者：打开过程任何异常都直接告诉老板 + 落日志
            var m = e && (e.stack || e.message) || String(e);
            dlog('open FAIL ' + m);
            toast('打开视频工作台失败：' + (e && e.message || e));
            try { page.classList.remove('open'); page.style.display = 'none'; var pj = document.getElementById('pjPage'); if (pj) pj.classList.add('open'); } catch (e2) { }
        }
    }

    /* ---------- 调试钩子 ---------- */

    window.__av = {

        _thumbState: function () { return { jobs: thumbJobs.length, live: thumbLive, cached: Object.keys(thumbCache).length, ok: thumbOkCount, fail: thumbFailCount, failed: Object.keys(thumbFailCache).length, mkCalls: mkThumbCalls, vq: videoThumbQueue.length, vbusy: videoThumbBusy, nativeOff: nativeThumbDisabled, nativeFails: consecutiveNativeFails }; },
        _codecState: function () { return { blocked: S.codecBlocked, cache: Object.keys(S.codec), probe: S.codec }; },
        /* v75：App 内转码已移除（老板 2026-11-18）。保留格式说明入口。 */
        _showFormatHelp: showFormatHelp,
        _refreshFolder: refreshFolder,
        open: open,
        back: back,
        state: function () {
            return {
                project: S.project, mode: S.meta && S.meta.mode, files: S.files.length,
                cur: S.cur, fps: S.fps, effFps: effFps(), port: S.serverPort,
                marks: S.marks && S.marks.marks.length,
                folderName: S.meta && S.meta.folderName
            };
        },
        marks: function () { return S.marks; },
        files: function () { return S.files; },
        /* F-19：QA 要求「别留只写不读的悬空状态」，这里把它读出来供探针验证 */
        rebuildHint: function () {
            return {
                unknown: !!S.rebuildUnknown,
                visible: !!(rebuildHintEl && rebuildHintEl.style.display !== 'none'),
                text: rebuildHintEl ? rebuildHintEl.textContent : ''
            };
        },
        _S: S,
        _setVideoTime: function (t) { setTime(t); renderPos(); renderBtnStates(); },
        _markSplit: markSplit,
        _toggleMerge: toggleMerge,
        _toggleMulti: toggleMulti,
        _stepTime: stepTime,
        _togglePlay: togglePlay,
        _exportJson: function () { return L.buildExport(S.meta, S.marks, S.files); },
        _setFps: function (f) { S.meta.fps = f; S.meta.fpsSource = 'manual'; S.fps = f; renderStepBox(); renderPos(); },
        /* F-19：探针入口（验证侧栏弱提示真的会被消费） */
        _setRebuildUnknown: setRebuildUnknown,
        _checkRebuild: checkRebuild
    };
})();

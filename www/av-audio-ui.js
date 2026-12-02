/* 摸鱼台 v76 —— 音频 UI 层（F-01）
 *
 * 从 av-ui.js 抽出的音频播放引擎。定位：只做音频有、视频没有的事。
 *
 * 为什么先搬这一块：av-ui.js 里音频和视频的逻辑是真交错的——
 * applyStageMode() 一个函数里既切 <video> 又切 <canvas>，playCurrent() 里
 * 两种播放器分支混着写。这种交错没法靠「整个函数搬走」解决，硬拆就是重写。
 *
 * 但播放引擎是干净的：AP 状态 + 8 个函数自成一体，唯一的对外依赖是
 * 渲染回调（画进度、画播放按钮、刷新波形头）和 vizCache（解码结果）。
 * 把这两样做成注入，引擎就能整体搬走，且可以脱离 DOM 单测。
 *
 * 解耦原则：本模块不认识 S（App 全局状态）、不认识 DOM 元素，
 * 只认识自己持有的 AP 和注入进来的几个回调。这样它才能在 Node 里被测。
 */
(function () {
    'use strict';

    /* AP 状态：ctx/src/buf 是 WebAudio 三件套，offset 是我们自己维护的播放位置 */
    var AP = {
        ctx: null, src: null, buf: null,
        playing: false, startedAt: 0, offset: 0, dur: 0, name: null
    };

    /* 注入点。默认空实现，由 av-ui.js 在初始化时填。 */
    var dep = {
        getViz: function () { return null; },      // name → {mono:[], sr, dur}
        onPos: function () { },                    // 需要重画进度
        onPlayBtn: function () { },                // 需要刷新播放按钮
        onVizHead: function () { },                // 需要重画波形播放头
        log: function () { }
    };

    function configure(d) {
        if (!d) return;
        if (d.getViz) dep.getViz = d.getViz;
        if (d.onPos) dep.onPos = d.onPos;
        if (d.onPlayBtn) dep.onPlayBtn = d.onPlayBtn;
        if (d.onVizHead) dep.onVizHead = d.onVizHead;
        if (d.log) dep.log = d.log;
    }

    function ctxOf() {
        if (!AP.ctx) {
            var AC = window.AudioContext || window.webkitAudioContext;
            if (!AC) return null;
            AP.ctx = new AC();
        }
        /* 移动端首次交互前 ctx 会被挂起，每次取用时顺手唤醒 */
        if (AP.ctx.state === 'suspended') { try { AP.ctx.resume(); } catch (e) { } }
        return AP.ctx;
    }

    function stop() {
        if (AP.src) {
            try { AP.src.onended = null; AP.src.stop(); } catch (e) { }
            try { AP.src.disconnect(); } catch (e) { }
            AP.src = null;
        }
        AP.playing = false;
    }

    function unload() {
        stop();
        AP.buf = null;
        AP.name = null;
        AP.offset = 0;
        AP.dur = 0;
    }

    /**
     * 装载一段音频到引擎。
     * 数据来自 vizCache（波形分析时已 decodeAudioData 过），不重新解码——
     * 手机上重解一遍 3 分钟音频要好几秒，用户会以为卡死。
     */
    function load(name) {
        var c = dep.getViz(name);
        if (!c || AP.name === name) return !!c;
        stop();
        var ctx = ctxOf();
        if (!ctx) return false;
        try {
            var buf = ctx.createBuffer(1, c.mono.length, c.sr);
            buf.copyToChannel(c.mono, 0);
            AP.buf = buf;
            AP.name = name;
            AP.dur = buf.duration;
            AP.offset = 0;
            return true;
        } catch (e) {
            dep.log('apLoad ERR ' + (e && e.message || e));
            return false;
        }
    }

    function time() {
        if (AP.playing && AP.ctx) {
            var tt = AP.offset + (AP.ctx.currentTime - AP.startedAt);
            return Math.min(tt, AP.dur || tt);
        }
        return AP.offset;
    }

    var ticker = null;
    function startTicker() {
        if (ticker) return;
        ticker = setInterval(function () {
            if (!AP.playing) { clearInterval(ticker); ticker = null; return; }
            dep.onPos();
            dep.onVizHead();
        }, 100);
    }

    function play() {
        if (!AP.buf) return false;
        if (AP.playing) return true;
        var ctx = ctxOf();
        if (!ctx) return false;
        /* 播完之后再点播放：从头来 */
        if (AP.offset >= (AP.dur || 0) - 1e-3) AP.offset = 0;
        var src = ctx.createBufferSource();
        src.buffer = AP.buf;
        src.connect(ctx.destination);
        src.onended = function () {
            if (AP.src === src) {
                AP.offset = 0;
                AP.playing = false;
                AP.src = null;
                dep.onPos();
                dep.onPlayBtn();
            }
        };
        try { src.start(0, AP.offset); } catch (e) { return false; }
        AP.src = src;
        AP.startedAt = ctx.currentTime;
        AP.playing = true;
        startTicker();
        return true;
    }

    function pause() {
        if (!AP.playing) return;
        AP.offset = time();
        stop();
        dep.onPlayBtn();
    }

    function seek(t) {
        t = Math.max(0, Math.min(t, AP.dur || 0));
        var was = AP.playing;
        if (was) { stop(); AP.offset = t; play(); }
        else AP.offset = t;
        dep.onPos();
    }

    /** 时长：优先引擎自报，其次解码结果兜底（部分 WebView 拿不到容器时长） */
    function duration(fallbackViz) {
        if (AP.dur > 0) return AP.dur;
        if (fallbackViz && fallbackViz.dur > 0) return fallbackViz.dur;
        return 0;
    }

    window.__avAudioUi = {
        configure: configure,
        load: load,
        play: play,
        pause: pause,
        stop: stop,
        seek: seek,
        time: time,
        duration: duration,
        unload: unload,
        isPlaying: function () { return AP.playing; },
        hasBuffer: function () { return !!AP.buf; },
        currentName: function () { return AP.name; },
        /* 仅测试用：直接读内部状态，生产代码不要依赖 */
        _state: function () { return AP; }
    };
})();

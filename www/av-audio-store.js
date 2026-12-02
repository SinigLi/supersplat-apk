/* 摸鱼台 v76 —— 音频工程存储层（F-02）
 *
 * 从 av-store.js 抽出的**音频专属**部分。定位：只做音频有、视频没有的事，
 * 不做通用存储（通用件留在 av-store.js，两边共用一个实现）。
 *
 * 为什么不全拆：av-store.js 里 mode 分支只有 9 处、且都在通用装配函数里。
 * 把这些劈成两套，等于把一条装配线锯成两条，日后改视频那边要同步改两遍——
 * 风险大于收益。真正独立的是音频的**导出规则**，所以按能力拆，不按文件硬切。
 *
 * 边界：本模块只被 av-store.js 在 meta.mode === 'audio' 时调用。
 */
(function () {
    'use strict';

    /* 音频支持的扩展名（与 av-store.js 的 AUDIO_EXT 同源，音频侧独立维护） */
    var EXT = ['wav', 'mp3', 'flac', 'm4a', 'ogg', 'aac'];

    /* 音频默认步进（秒）。需求 F-08：分割/合并按 stepAudio 量化。 */
    var STEP = 0.05;

    /* 音频没有帧概念，所有点只写秒。保留 2 位小数与 CSV 一致。 */
    function secOf(v) {
        return Number(Number(v).toFixed(2));
    }

    /**
     * 音频 split 点 → 导出点位。
     * 需求 F-07：音频不得产出多帧参考点，所以这里只有 split。
     * 视频侧会额外写 at_frame，音频刻意不写——写了反而让下游误判。
     */
    function splitPoint(t) {
        return { type: 'split', at_seconds: secOf(t) };
    }

    /**
     * 音频点位排序键：只按秒。视频按帧，两边不同源，所以各自实现。
     * 缺 at_seconds 的（理论上不该有）当 0 处理，排最前。
     */
    function pointKey(pt) {
        return pt && pt.at_seconds != null ? pt.at_seconds : 0;
    }

    /**
     * 音频步进量化：四舍五入到 STEP 网格。
     * 不做「贴近已有点吸附」——那是 snapT 的事，在通用层。
     */
    function quantize(t, step) {
        var st = step || STEP;
        return Math.round(t / st) * st;
    }

    /** 音频导出时段的秒数显示（与视频帧显示区分，避免误用 fmt2 的帧语义） */
    function fmtSec(n) {
        return Number(n).toFixed(2) + 's';
    }

    /**
     * 音频的 char_ref → 导出挂载（F-04，修实测到的真缺陷）。
     *
     * 视频侧按帧挂：段首帧 → target.chars，对上某个 point 帧 → 挂该 point，
     * 其余 → 挂 target.chars 并带 at_frame。
     *
     * 音频没有帧，这套规则必须改：
     *   - **一律挂 target.chars**（point 是切点，不是打标位置）
     *   - **绝不写 at_frame**（写了下游会当成视频产物）
     *   - merge_prev 段跳过（与视频同一约定，老板定稿）
     *
     * 旧实现在音频模式下照跑帧逻辑，导出里出现 at_frame: 25 这种
     * 在音频工程中毫无意义的字段。这是拆分时顺手测出来的既有缺陷。
     */
    function mountChars(node, refs) {
        if (!refs || !refs.length) return;
        if (node.merge_prev) return;          /* merge_prev 段无段级 chars */
        var buf = node.chars && node.chars.length ? node.chars : [];
        refs.forEach(function (ref) {
            (ref.chars || []).forEach(function (c) {
                if (!c || !c.name) return;
                var e = {
                    name: c.name,
                    global_desc: c.global_desc != null ? c.global_desc
                        : (c.orig_char_desc != null ? c.orig_char_desc : ''),
                    prompt_extend: c.prompt_extend != null ? c.prompt_extend
                        : (c.dest_char_desc != null ? c.dest_char_desc : '')
                };
                if (c.mask) e.mask = c.mask;
                buf.push(e);
            });
        });
        if (buf.length) node.chars = buf;
    }

    window.__avAudioStore = {
        EXT: EXT,
        STEP: STEP,
        secOf: secOf,
        splitPoint: splitPoint,
        pointKey: pointKey,
        quantize: quantize,
        fmtSec: fmtSec,
        mountChars: mountChars
    };
})();

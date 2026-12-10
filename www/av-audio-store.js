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
    /* ========== v94：区间模型（老板 2026-12-03 定稿） ==========
     *
     * 一段音频只有一个人说话。多角色只可能来自「这一段被切成了几个区间」，
     * 所以打标的单位不是段，而是**段内互不相交的区间**。
     *
     * 为什么不再用 chars 数组当写入面：
     *   chars 是「这段有谁」，天然允许多个，界面就会退化成多选；
     *   而真实语义是「第几分钟到第几分钟是谁」，是个时间区间到角色的映射。
     *   模型错了，界面只能靠约束勉强对，早晚再漏。
     *
     * 存储：char_ref.ranges = [{ at:<段内起点秒>, cardId, name, ... }]
     *   at 用段内秒（0 表示段首），与 split 点的 at 同刻度，换算绝对时间只要加 start_seconds。
     *   旧数据只有 chars[]，读取时折算成单个区间 at=0，不迁移不丢数据。
     */

    /** 该段的切点（段内秒，升序、去重、去掉 <=0 与 >=时长） */
    function splitAts(marks, seg, dur) {
        var out = [];
        ((marks && marks.marks) || []).forEach(function (m) {
            if (m.type !== 'split' || m.seg !== seg) return;
            var v = Number(m.at);
            if (!isFinite(v) || v <= 0) return;
            if (dur != null && isFinite(dur) && v >= dur) return;
            out.push(Number(v.toFixed(3)));
        });
        out.sort(function (a, b) { return a - b; });
        var uniq = [];
        out.forEach(function (v) { if (!uniq.length || Math.abs(uniq[uniq.length - 1] - v) > 1e-6) uniq.push(v); });
        return uniq;
    }

    /** 该段被切点划出的区间 [{start, end, at}]（段内秒；at = 区间起点） */
    function segRanges(marks, seg, dur) {
        var cuts = splitAts(marks, seg, dur);
        var d = (dur != null && isFinite(dur) && dur > 0) ? dur : null;
        var bounds = [0].concat(cuts);
        var out = [];
        bounds.forEach(function (st, i) {
            var en = (i + 1 < bounds.length) ? bounds[i + 1] : d;
            out.push({ at: st, start: st, end: en });
        });
        return out;
    }

    /** 区间包含判定：at 落在哪个区间（用于「光标在哪个区间」） */
    function rangeAt(ranges, t) {
        if (!ranges || !ranges.length) return null;
        for (var i = 0; i < ranges.length; i++) {
            var r = ranges[i];
            var nx = (i + 1 < ranges.length) ? ranges[i + 1].at : Infinity;
            if (t >= r.at - 1e-6 && t < nx - 1e-6) return r;
        }
        return ranges[ranges.length - 1];
    }

    /** 取某段的区间表（读旧 chars 折算，保证老工程打开就有东西） */
    function segRangeList(marks, seg, dur) {
        var m = segCharRef(marks, seg);
        if (!m) return [];
        if (m.ranges && m.ranges.length) {
            return m.ranges.slice().sort(function (a, b) { return (a.at || 0) - (b.at || 0); });
        }
        /* 旧结构 chars[]：整段一个角色。多角色是老数据的病，取第一个，
         * 其余不静默丢弃——由 migrateCharRefs 在加载时打日志说明。 */
        var first = (m.chars || []).filter(function (c) { return c && c.name; })[0];
        if (!first) return [];
        var e0 = {
            at: 0, cardId: first.cardId, name: first.name,
            global_desc: first.global_desc != null ? first.global_desc : (first.orig_char_desc != null ? first.orig_char_desc : ''),
            prompt_extend: first.prompt_extend != null ? first.prompt_extend : (first.dest_char_desc != null ? first.dest_char_desc : '')
        };
        /* v97：段级文本字段（旧结构）折算到 at=0 区间，读取口径统一 */
        if (m.text_new != null) e0.text_new = m.text_new;
        if (m.text_src_edited != null) e0.text_src_edited = m.text_src_edited;
        if (m.target_lang != null) e0.target_lang = m.target_lang;
        return [e0];
    }

    /**
     * 给「段内某个区间」写入角色。空 card 表示清掉这个区间。
     * 同一段里多个区间共用一个 char_ref，区间表整体重写。
     * @returns {changed:boolean}
     */
    function setRangeChar(marks, seg, at, card, anchor) {
        var m = segCharRef(marks, seg);
        if (!m) {
            if (!card) return false;
            m = {
                id: 'cr-' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36),
                type: 'char_ref', seg: seg, ranges: []
            };
            marks.marks.push(m);
        }
        var list;
        if (m.ranges && m.ranges.length) list = m.ranges.slice();
        else list = segRangeList(marks, seg, anchor && anchor.duration).slice();

        var key = Number(Number(at || 0).toFixed(3));
        var idx = -1;
        list.forEach(function (r, i) { if (Math.abs((r.at || 0) - key) < 1e-6) idx = i; });
        var before = idx >= 0 ? JSON.stringify(list[idx]) : '';

        if (!card) {
            if (idx < 0) return false;
            list.splice(idx, 1);
        } else {
            /* v97：区间级文本字段（老板 08:23：每个分割点的台词/语言独立）。
             * 先继承旧条目已有的，再用本次传入的覆盖——避免重复打标时静默丢字段。 */
            var prev = idx >= 0 ? list[idx] : null;
            var entry = {
                at: key,
                cardId: card.cardId,
                name: card.name || '',
                global_desc: card.global_desc != null ? card.global_desc : '',
                prompt_extend: card.prompt_extend != null ? card.prompt_extend : ''
            };
            ['text_new', 'text_src_edited', 'target_lang', 'text_src_lang', 'text_zh_edited'].forEach(function (k) {
                if (prev && prev[k] != null) entry[k] = prev[k];
                if (card[k] !== undefined) {
                    if (card[k] == null || card[k] === '') delete entry[k];
                    else entry[k] = card[k];
                }
            });
            if (idx >= 0) list[idx] = entry; else list.push(entry);
        }
        list.sort(function (a, b) { return (a.at || 0) - (b.at || 0); });

        if (!list.length) {
            removeSegCharRef(marks, seg);
            return true;
        }
        m.ranges = list;
        delete m.chars;              /* 新结构不再写 chars，避免两套并存 */
        if (anchor && anchor.start_seconds != null) {
            m.start_seconds = secOf3(anchor.start_seconds);
            if (anchor.duration != null) m.duration = secOf3(anchor.duration);
        }
        delete m.at;
        return JSON.stringify(list) !== before || idx < 0;
    }

    /**
     * 切点变化后清理区间表：只保留 at=0 与仍然存在的切点。
     * 返回 {kept, dropped} 供日志；不改切点，只对齐角色。
     */
    function pruneRanges(marks, seg, dur) {
        var m = segCharRef(marks, seg);
        if (!m) return { kept: 0, dropped: 0 };
        var list = (m.ranges && m.ranges.length) ? m.ranges.slice() : [];
        if (!list.length) return { kept: 0, dropped: 0 };
        var cuts = splitAts(marks, seg, dur);
        var ok = { '0.000': 1 };
        cuts.forEach(function (v) { ok[Number(v).toFixed(3)] = 1; });
        var kept = list.filter(function (r) {
            var k = Number(Number(r.at || 0).toFixed(3));
            return k === 0 || ok[k.toFixed(3)];
        });
        var dropped = list.length - kept.length;
        if (dropped > 0) {
            if (kept.length) m.ranges = kept;
            else removeSegCharRef(marks, seg);
        }
        return { kept: kept.length, dropped: dropped };
    }

    /** 段是否有任何角色（区间或旧 chars 任一有值） */
    function segHasChar(marks, seg, dur) {
        return segRangeList(marks, seg, dur).length > 0;
    }

    /* v94：导出按区间展开。每个区间一个 chars 条目（一区间一角色）。
     * 区间起点写进 at_seconds，下游据此知道「这一段内从第几秒起是这个角色」。
     * 段首区间（at=0）保持旧形态不写 at_seconds —— 那是历史字段语义，
     * 下游 audio_marks_remap.py 认 at 缺省为段首，多写反而多一条判据。 */
    function mountChars(node, refs, origTexts) {
        if (!refs || !refs.length) return;
        /* v97：merge_prev 段不再整体跳过 —— 头部区间(at=0)归上一段不导出，
         * 其余区间（分割出来的）照常导出（老板 08:23 第二条）。 */
        var buf = node.chars && node.chars.length ? node.chars : [];
        refs.forEach(function (ref) {
            var list = (ref.ranges && ref.ranges.length) ? ref.ranges : null;
            if (!list) {
                /* 旧结构兜底：chars[] 原样展开（多角色属于历史数据，不在这里改写语义） */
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
                return;
            }
            list.slice().sort(function (a, b) { return (a.at || 0) - (b.at || 0); })
                .forEach(function (r) {
                    if (!r) return;
                    /* v97：没角色但有文本/语言的区间也要出条目（只改台词/设语言的情况） */
                    var hasText = !!(r.text_new || r.text_src_edited || r.target_lang || r.text_src_lang || r.text_zh_edited);
                    if (!r.name && !hasText) return;
                    var e = {
                        name: r.name || '',
                        global_desc: r.global_desc != null ? r.global_desc : '',
                        prompt_extend: r.prompt_extend != null ? r.prompt_extend : ''
                    };
                    var at = Number(r.at || 0);
                    /* v97：merge_prev 段的头部区间（at=0）属于上一段，不导出——
                     * 否则上一段（合并目标）和本段各出一条同人 chars，下游重复替换。 */
                    if (node.merge_prev && at <= 1e-6) return;
                    if (at > 1e-6) e.at_seconds = Number(at.toFixed(3));
                    if (r.mask) e.mask = r.mask;
                    /* v97：区间级文本/语言字段 → chars 条目 */
                    if (r.text_new) e.text_new = r.text_new;
                    if (r.text_src_edited) e.text_src = r.text_src_edited;
                    if (r.target_lang) e.target_lang = r.target_lang;
                    /* v117：原语言 + 中文台词修改稿透传（导出名按 audio_marks 口径：src 前缀=编辑态） */
                    if (r.text_src_lang) e.text_src_lang = r.text_src_lang;
                    if (r.text_zh_edited) e.text_zh = r.text_zh_edited;
                    /* v121 老板 20:10 拍板（方案A）：CSV 清单原始台词随条目导出，
                     * 修改稿覆盖语义不变，PC 端自行判断优先级；未修改的段也能拿到原文。 */
                    var _orig = origTexts && origTexts[node.target];
                    if (_orig && _orig.text) e.text_src_orig = _orig.text;
                    if (_orig && _orig.text_zh) e.text_zh_orig = _orig.text_zh;
                    buf.push(e);
                });
        });
        if (buf.length) node.chars = buf;
    }

    /* v96：段级文本字段 → 导出 node。
     * 此前 App 导出只带 chars，text_new/regen 只活在 marks 里 —— 探针实测
     * buildExport 产物里没有这两个字段，PC 拿不到「谁要重新生成」。
     * text_src_edited（改过的原台词）导出为 text_src；warn/note 一并透传。 */
    function mountText(node, refs) {
        if (!refs || !refs.length) return;
        refs.forEach(function (ref) {
            /* v97：文本字段已下沉到区间（chars 条目级），段级只在老数据
             * （无 ranges 文本、段级字段还在）时兜底输出，避免双写。 */
            var rangeHasText = !!(ref.ranges && ref.ranges.some(function (r) {
                return r && (r.text_new || r.text_src_edited || r.target_lang || r.text_src_lang || r.text_zh_edited);
            }));
            if (!rangeHasText) {
                if (ref.text_new != null && ref.text_new !== '') node.text_new = ref.text_new;
                if (ref.text_src_edited != null && ref.text_src_edited !== '') node.text_src = ref.text_src_edited;
                if (ref.target_lang && !node.target_lang) node.target_lang = ref.target_lang;
            }
            if (ref.regen === true) node.regen = true;
            if (ref.text_warn) node.text_warn = ref.text_warn;
            if (ref.note && !node.note) node.note = ref.note;
        });
    }

    /* ========== 阶段 1：段级标签 + 段锚点（F-18） ==========
     *
     * 视频的 char_ref 是「时刻级」（at = 段内秒，对应一帧，带遮罩），音频没有帧，
     * 打标天然是「这一段是谁在说话」，所以这里是段级：{ id, type, seg, start_seconds, duration, chars }。
     *
     * 两种粒度必须共存：视频侧 F-17 要求零回归，不能为了音频把 at 删掉。
     * 所以本模块只提供音频自己的实现，av-store 那边视频分支原样不动。
     */

    /* 段锚点索引：label → { start_seconds, duration }。
     * 来源优先级（都由调用方决定后塞进来）：
     *   1. meta.segAnchors（从 切分清单.csv 的「起点秒 / 时长秒」列读出，唯一可靠来源）
     *   2. 标记自带的 start_seconds（导出产物回灌）
     * 为什么不做「段首或累计时长推算」：重建后累计时长会变，起点秒不会。 */
    function anchorsIndex(meta, marks) {
        var out = {};
        var src = (meta && meta.segAnchors) || null;
        if (src) {
            Object.keys(src).forEach(function (k) {
                var a = src[k] || {};
                if (a.start_seconds == null) return;
                out[k] = {
                    start_seconds: secOf3(a.start_seconds),
                    duration: a.duration == null ? null : secOf3(a.duration)
                };
            });
        }
        ((marks && marks.marks) || []).forEach(function (m) {
            if (!m || m.type !== 'char_ref' || m.start_seconds == null) return;
            if (out[m.seg]) return;                    /* 清单优先，标记只兜底 */
            out[m.seg] = {
                start_seconds: secOf3(m.start_seconds),
                duration: m.duration == null ? null : secOf3(m.duration)
            };
        });
        return out;
    }

    /* 3 位小数：与 切分清单.csv 的精度、PC 侧 remap 脚本一致 */
    function secOf3(v) {
        var n = Number(v);
        return isFinite(n) ? Number(n.toFixed(3)) : null;
    }

    /** 某段的段级标签条目（同段至多一条，这是 F-04 的前提） */
    function segCharRef(marks, seg) {
        var hit = null;
        ((marks && marks.marks) || []).forEach(function (m) {
            if (m.type === 'char_ref' && m.seg === seg) hit = m;
        });
        return hit;
    }

    /**
     * 写入段级标签。段级 = 一段一条，重复写就覆盖（不去重多条）。
     * @param {object} marks
     * @param {string} seg 段 label
     * @param {Array} chars [{cardId,name,global_desc,prompt_extend,mask}]
     * @param {object} anchor {start_seconds,duration} 可为 null（拿不到就留空，不编造）
     */
    function upsertSegCharRef(marks, seg, chars, anchor) {
        var m = segCharRef(marks, seg);
        if (!m) {
            m = {
                id: 'cr-' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36),
                type: 'char_ref', seg: seg, chars: []
            };
            marks.marks.push(m);
        }
        m.chars = chars || [];
        /* 只有真的拿到才写，拿不到就不写——宁可缺字段，也不写 0 去骗下游 */
        if (anchor && anchor.start_seconds != null) {
            m.start_seconds = secOf3(anchor.start_seconds);
            if (anchor.duration != null) m.duration = secOf3(anchor.duration);
        }
        delete m.at;                 /* 段级不留时刻字段 */
        return m;
    }

    function removeSegCharRef(marks, seg) {
        var before = marks.marks.length;
        marks.marks = marks.marks.filter(function (m) { return !(m.type === 'char_ref' && m.seg === seg); });
        return marks.marks.length < before;
    }

    /**
     * 旧数据兼容：把带 at 的时刻级 char_ref 归并成段级。
     * 规则（DEVELOPMENT 阶段 1 第 3 条）：同段多条取最后一条。
     * 为什么取最后一条而不是合并：时刻级本来就是「某一帧上的标注」，
     * 段级只能表达一个身份，合并多帧的多个人物反而会造出一个谁也不是的混合体。
     * 返回 {migrated, dropped} 供调用方写日志。
     */
    function migrateCharRefs(marks) {
        var list = (marks && marks.marks) || [];
        var lastBySeg = {};
        var legacy = [];
        list.forEach(function (m) {
            if (m && m.type === 'char_ref' && m.at != null) legacy.push(m);
        });
        if (!legacy.length) return { migrated: 0, dropped: 0 };
        legacy.forEach(function (m) {
            var cur = lastBySeg[m.seg];
            /* 「最后一条」按数组顺序算：后写的覆盖先写的 */
            if (!cur || list.indexOf(m) > list.indexOf(cur)) lastBySeg[m.seg] = m;
        });
        var dropped = 0;
        legacy.forEach(function (m) {
            var keep = lastBySeg[m.seg] === m;
            if (!keep) {
                marks.marks.splice(marks.marks.indexOf(m), 1);
                dropped++;
                return;
            }
            if (m.start_seconds == null) {
                /* 旧数据没有锚点：at 只是段内秒，不能当起点秒用，只能留空 */
                delete m.at;
            } else {
                delete m.at;
            }
        });
        return { migrated: Object.keys(lastBySeg).length, dropped: dropped };
    }

    /**
     * 分割点的段级影响（F-05）：切开后两段都不是原来那段了，标签必须清空。
     * 只清「段级」char_ref，不动视频的时刻级数据。
     * 返回被清掉的段标签（无则 null），UI 据此提示「需重新打标」。
     */
    function clearLabelsOnSplit(marks, seg) {
        /* 注意：不能用 segCharRef 的返回值来统计。
         * 旧数据迁移前，同一段可能同时有多条带 at 的 char_ref；
         * segCharRef 只返回最后一条，拿它统计就会「报 1 删多」，
         * 而 removeSegCharRef 是按段删全部——数字说少、实际删多，是个静默偏差。 */
        var total = 0, found = false;
        ((marks && marks.marks) || []).forEach(function (m) {
            if (m.type !== 'char_ref' || m.seg !== seg) return;
            found = true;
            /* v94：区间模型下按区间数统计，不再看 chars 长度 */
            total += (m.ranges && m.ranges.length) ? m.ranges.length : (m.chars || []).length;
        });
        if (!found) return null;
        removeSegCharRef(marks, seg);
        return { seg: seg, chars: total };
    }

    /**
     * 合并的段级影响（F-06）：后段并入前段 → 后段标签丢弃，前段标签保留。
     * 前段根本不用动，这里只负责把后段的清掉并报告「丢了什么」。
     */
    function dropLabelsOnMerge(marks, seg) {
        /* 同 clearLabelsOnSplit：按段删全部，名字就要全部收集，
         * 否则「丢了什么」这个提示会说少。 */
        var names = [], found = false;
        ((marks && marks.marks) || []).forEach(function (m) {
            if (m.type !== 'char_ref' || m.seg !== seg) return;
            found = true;
            if (m.ranges && m.ranges.length) {
                m.ranges.forEach(function (r) { if (r && r.name) names.push(r.name); });
            } else {
                (m.chars || []).forEach(function (c) { if (c && c.name) names.push(c.name); });
            }
        });
        if (!found) return null;
        removeSegCharRef(marks, seg);
        return { seg: seg, names: names };
    }

    /* ---------- 切分清单.csv → 段锚点 ----------
     *
     * 真实表头（11 列，实测）：
     *   段号,起点时间码,终点时间码,起点秒,终点秒,时长秒,人声片段,背景片段,原声片段,说话人,台词
     * 必须按列名取值，不能按下标：audio_man 的 _DEFAULT_HEADER 只定义 9 列，
     * 说话人/台词是后面流程追加的，列序在别的工程里可能不同。
     *
     * 解析复用 storyboard.js 的 parseCsv（已处理 CRLF / 引号内逗号 / 全半角），
     * 不另写一份——那边是同一批文件喂出来的，行为已经对齐过。
     */
    function csvGrid(text) {
        var sb = window.__storyboard;
        if (sb && sb.parseCsv) {
            var g = sb.parseCsv(text);
            if (Array.isArray(g)) return g;
        }
        /* 兜底：极简解析（宁可粗糙，也不能因为 storyboard 没加载就整块不可用） */
        return String(text || '').replace(/\r/g, '').split('\n').filter(function (l) { return l.trim(); })
            .map(function (l) { return l.split(',').map(function (c) { return c.trim(); }); });
    }

    function numOf(v) {
        var n = parseFloat(String(v == null ? '' : v).trim());
        return isFinite(n) ? n : null;
    }

    /**
     * 由 切分清单.csv 得到 label → {start_seconds,duration,speaker,text}。
     * label 的算法必须与 buildFileList 一致：有尾部数字用数字，否则 auto-N。
     * 这里按「人声片段」列的文件名反推（seg001_vocals.wav → parseSeq 末尾不是数字 → auto-N），
     * 所以调用方要传 files 进来对齐，不能自己猜。
     */
    function anchorsFromCsv(text, files) {
        var grid = csvGrid(text);
        if (!grid || grid.length < 2) return { ok: false, reason: 'CSV 为空或没有数据行', anchors: {} };
        var head = grid[0].map(function (h) { return String(h || '').trim().toLowerCase(); });
        function col() {
            for (var a = 0; a < arguments.length; a++) {
                var want = String(arguments[a]).toLowerCase();
                var i = head.indexOf(want);
                if (i >= 0) return i;
            }
            return -1;
        }
        var iSeg = col('段号', 'seg'), iStart = col('起点秒', 'start'),
            iDur = col('时长秒', 'duration', '时长'), iEnd = col('终点秒', 'end'),
            iVocal = col('人声片段', 'vocals'), iSpk = col('说话人', 'speaker'),
            iText = col('台词', 'text', 'line'),
            /* v96：中文台词列（老板 2026-12-04：后续 CSV 会加这个字段，检测到就用） */
            iTextZh = col('中文台词', '中文翻译', '中文'),
            /* v117：原语言列（老板 2026-12-10：CSV 新增字段，打标页显示+可编辑） */
            iTextLang = col('原语言', '源语言', '语言');
        if (iStart < 0) return { ok: false, reason: 'CSV 缺「起点秒」列', anchors: {} };

        /* 修复（2026-12-03 老板真机）：一个文件都没有时，报「清单不属于本工程」是误导。
         * 真正原因是工程没关联文件夹，不是清单错。两种情况要分开说。 */
        if (!files || !files.length) {
            return {
                ok: false,
                reason: '当前工程还没有文件——请先选一个文件夹（音频选 audio/vocals 那一层），再关联清单',
                anchors: {}
            };
        }
        var byName = {};
        (files || []).forEach(function (f) {
            byName[f.name.replace(/\.[^.]+$/, '')] = f;      /* 去扩展名，和导出 target 口径一致 */
        });

        var anchors = {}, rows = 0, bad = 0, unmatched = [];
        for (var r = 1; r < grid.length; r++) {
            var row = grid[r];
            if (!row || !row.length) continue;
            var st = numOf(row[iStart]);
            if (st == null) { bad++; continue; }
            rows++;
            /* 定位 label：优先按「人声片段」的真实文件名，其次按段号 */
            var label = null;
            var vocal = iVocal >= 0 ? String(row[iVocal] || '').trim() : '';
            var base = vocal.replace(/^.*[\\/]/, '').replace(/\.[^.]+$/, '');
            if (base) {
                var f = byName[base];
                if (f) label = f.label;
            }
            if (!label && iSeg >= 0) {
                var segNo = String(row[iSeg] || '').trim().replace(/^0+/, '');
                var hit = null;
                (files || []).forEach(function (f2) {
                    /* QA 2026-12-02 P1：真实命名 seg001_vocals.wav 的 seq 是 null
                     * （parseSeq 只认末尾数字，末尾是 vocals），于是
                     * String(f.seq) === segNo 恒不成立 —— 兜底形同虚设，
                     * 且整体还返回 ok:true，上层以为成功。这里改成
                     * seq 取不到时从文件名里捞第一段数字。 */
                    var fSeq = f2.seq;
                    if (fSeq == null) {
                        var mNum = String(f2.name || '').match(/(\d+)/);
                        if (mNum) fSeq = parseInt(mNum[1], 10);
                    }
                    if (fSeq != null && String(fSeq) === segNo) hit = f2;
                });
                if (hit) label = hit.label;
            }
            if (!label) { unmatched.push(vocal || ('#' + r)); continue; }
            var dur = iDur >= 0 ? numOf(row[iDur]) : null;
            if (dur == null && iEnd >= 0) {
                var en = numOf(row[iEnd]);
                if (en != null) dur = en - st;
            }
            anchors[label] = {
                start_seconds: secOf3(st),
                duration: dur == null ? null : secOf3(dur),
                speaker: iSpk >= 0 ? String(row[iSpk] || '').trim() : '',
                text: iText >= 0 ? String(row[iText] || '') : '',
                text_zh: iTextZh >= 0 ? String(row[iTextZh] || '').trim() : '',
                /* v117：原语言（列缺失/空 = 不设，UI 回落空态） */
                text_lang: iTextLang >= 0 ? String(row[iTextLang] || '').trim() : ''
            };
        }
        /* QA 2026-12-02 P1：有数据行却一条都没匹配上，不能算成功。
         * 「解析成功、零锚点、不报错」是最难查的一类故障 —— 上层看到 ok:true
         * 就不会提示用户，结果 F-19 又退化回 unknown 而没人知道为什么。 */
        if (rows > 0 && Object.keys(anchors).length === 0) {
            return {
                ok: false,
                reason: '清单有 ' + rows + ' 行，但没有一段能对上当前目录的文件（检查清单是否属于本工程）',
                rows: rows, bad: bad, unmatched: unmatched, anchors: anchors
            };
        }
        return { ok: true, rows: rows, bad: bad, unmatched: unmatched, anchors: anchors };
    }

    /* ================= 阶段 2：说话人自动绑定（F-10） =================
     *
     * 数据从哪来：CSV 的「说话人」列只写进 meta.segAnchors[seg].speaker，
     * 不写进 marks —— 认清单为真源，marks 只存「谁被绑成了哪个角色卡」。
     * 这样清单重新导入时说话人会跟着更新，不会和 marks 里的旧值打架。
     *
     * speakerMap 存哪：独立 localStorage 键 av-<工程>-spkmap，
     * 形如 { 'spk1': { cardId, name, global_desc, prompt_extend }, ... }。
     * 不放 meta 里是因为它是「映射关系」不是「工程属性」，
     * 而且谎报风险不同：meta 丢了工程还能开，map 丢了大不了重绑。
     */

    var SPK_MAP_KEY = function (name) { return 'av-' + name + '-spkmap'; };

    /**
     * 列出本工程所有说话人 + 各自段数 + 已映射角色。
     * 说话人取 anchors 的 speaker 字段（CSV 真源），marks 不参与。
     * @returns Array<{speaker, count, segs:[label], card: object|null}>
     */
    function speakersIndex(anchors, map) {
        var order = [], bySpk = {};
        Object.keys(anchors || {}).forEach(function (label) {
            var spk = String((anchors[label] || {}).speaker || '').trim();
            /* 空说话人不进列表：没有名字就没法「绑定给谁」，硬塞一个「未命名」
             * 分组反而会让老板以为漏了数据。段数在返回值外单独报。 */
            if (!spk) return;
            if (!bySpk[spk]) { bySpk[spk] = { speaker: spk, count: 0, segs: [] }; order.push(spk); }
            bySpk[spk].count++;
            bySpk[spk].segs.push(label);
        });
        /* 按说话人名自然序：spk2 要排在 spk10 前面，S01 同理 */
        order.sort(naturalCmpLocal);
        return order.map(function (spk) {
            var it = bySpk[spk];
            var card = (map && map[spk]) || null;
            return { speaker: it.speaker, count: it.count, segs: it.segs, card: card };
        });
    }

    function naturalCmpLocal(a, b) {
        var re = /(\d+)|(\D+)/g;
        var ax = String(a).match(re) || [], bx = String(b).match(re) || [];
        for (var i = 0; i < Math.min(ax.length, bx.length); i++) {
            var an = /^\d+$/.test(ax[i]), bn = /^\d+$/.test(bx[i]);
            if (an && bn) {
                var d = parseInt(ax[i], 10) - parseInt(bx[i], 10);
                if (d) return d;
            } else if (ax[i] !== bx[i]) {
                return ax[i] < bx[i] ? -1 : 1;
            }
        }
        return ax.length - bx.length;
    }

    /** 统计没有说话人的段数，给 UI 一句实话（不猜、不补） */
    function unlabeledSpeakerCount(anchors) {
        var n = 0;
        Object.keys(anchors || {}).forEach(function (label) {
            if (!String((anchors[label] || {}).speaker || '').trim()) n++;
        });
        return n;
    }

    /**
     * 把一个说话人绑到角色卡：批量刷该说话人的所有段。
     *
     * 为什么逐段 upsert 而不是改 mark 数组：段可能还没打过标（没有 char_ref），
     * 也可能已经有别的手动标注。前者要新建，后者要覆盖——同一件事，
     * 交给 upsertSegCharRef 一条路走完，避免这里再长出一套写入口。
     *
     * text_new / regen 不碰：那是「这一段要说什么」，与「这一段是谁」无关。
     * upsertSegCharRef 只改 chars 和锚点，正好。
     *
     * @returns {changed, created, replaced, skipped}
     */
    /* v117：批量目标语言 —— 全部 char_ref 区间（含无角色但带文本的）设同一值。
     * 返回 {segments, ranges} 供 UI 报数；val 空串 = 清除（回工程默认）。 */
    function applyTargetLangAll(marks, val) {
        var segs = {}, ranges = 0;
        (marks.marks || []).forEach(function (m) {
            if (m.type !== 'char_ref') return;
            var list = (m.ranges && m.ranges.length) ? m.ranges : null;
            if (!list) return;
            var touched = false;
            list.forEach(function (r) {
                if (!r) return;
                if (val) r.target_lang = val; else delete r.target_lang;
                ranges++; touched = true;
            });
            if (touched) segs[m.seg] = true;
        });
        return { segments: Object.keys(segs).length, ranges: ranges };
    }

    function applySpeaker(marks, anchors, segs, card) {
        if (!card || !card.cardId) return { changed: 0, created: 0, replaced: 0, skipped: 0 };
        var changed = 0, created = 0, replaced = 0, skipped = 0;
        (segs || []).forEach(function (seg) {
            var ax = (anchors || {})[seg];
            if (!ax) { skipped++; return; }
            /* v94：说话人绑定 = 整段归一个角色，所以走 setRangeChar(at=0)
             * 并且要把该段已有区间一并清掉（否则会留下别的区间的人）。 */
            var before = segRangeList(marks, seg, ax.duration);
            var had = before.length > 0;
            var mm = segCharRef(marks, seg);
            if (mm && mm.ranges) { delete mm.ranges; }
            if (mm && mm.chars) { delete mm.chars; }
            setRangeChar(marks, seg, 0, {
                cardId: card.cardId,
                name: card.name || '',
                global_desc: card.global_desc || '',
                prompt_extend: card.prompt_extend || ''
            }, { start_seconds: ax.start_seconds, duration: ax.duration });
            if (had) replaced++; else created++;
            changed++;
        });
        return { changed: changed, created: created, replaced: replaced, skipped: skipped };
    }

    /**
     * 还原某说话人的段为「没有角色」。
     *
     * 只删自己绑上去的那些：判断依据是 char_ref 里的 cardId 等于映射里的 cardId，
     * 且这一段只有这一个角色。别人手动加的、或多角色的段一律不动 ——
     * 「还原」不是「清空」，把用户另外做的标注一起抹掉是另一类事故。
     *
     * @returns {restored, kept}
     */
    function restoreSpeaker(marks, anchors, segs, card) {
        var restored = 0, kept = 0;
        (segs || []).forEach(function (seg) {
            var m = segCharRef(marks, seg);
            var list = segRangeList(marks, seg, (anchors || {})[seg] && anchors[seg].duration);
            if (!list.length) return;
            /* v94：整段只有这一个区间、且就是这个卡 → 移除；
             * 有别的区间（别的角色）则保留，不强拆别人的标注。 */
            var mine = list.length === 1 && card && card.cardId &&
                list[0].cardId === card.cardId;
            if (mine) {
                removeSegCharRef(marks, seg);
                restored++;
            } else {
                kept++;
            }
        });
        return { restored: restored, kept: kept };
    }

    /** 哪些段已经被绑成「这个角色卡」（用于 UI 显示已应用状态，不依赖 map 的记忆） */
    function segsBoundTo(marks, segs, cardId) {
        var out = [];
        (segs || []).forEach(function (seg) {
            var list = segRangeList(marks, seg, null);
            if (list.some(function (r) { return r.cardId === cardId; })) out.push(seg);
        });
        return out;
    }

    function loadSpeakerMap(name) {
        try {
            var raw = localStorage.getItem(SPK_MAP_KEY(name));
            if (raw) {
                var m = JSON.parse(raw);
                if (m && typeof m === 'object' && !Array.isArray(m)) return m;
            }
        } catch (e) { /* 损坏当空 */ }
        return {};
    }

    function saveSpeakerMap(name, map) {
        try {
            localStorage.setItem(SPK_MAP_KEY(name), JSON.stringify(map || {}));
            return true;
        } catch (e) { return false; }
    }

    window.__avAudioStore = {
        EXT: EXT,
        STEP: STEP,
        secOf: secOf,
        splitPoint: splitPoint,
        pointKey: pointKey,
        quantize: quantize,
        fmtSec: fmtSec,
        mountChars: mountChars,
        /* 阶段 1：段级标签 + 段锚点（F-04 / F-05 / F-06 / F-18） */
        anchorsIndex: anchorsIndex,
        secOf3: secOf3,
        segCharRef: segCharRef,
        /* v94 区间模型 */
        splitAts: splitAts,
        segRanges: segRanges,
        rangeAt: rangeAt,
        segRangeList: segRangeList,
        setRangeChar: setRangeChar,
        segHasChar: segHasChar,
        mountText: mountText,
        pruneRanges: pruneRanges,
        upsertSegCharRef: upsertSegCharRef,
        removeSegCharRef: removeSegCharRef,
        migrateCharRefs: migrateCharRefs,
        clearLabelsOnSplit: clearLabelsOnSplit,
        dropLabelsOnMerge: dropLabelsOnMerge,
        anchorsFromCsv: anchorsFromCsv,
        /* 阶段 2：说话人自动绑定（F-10） */
        speakersIndex: speakersIndex,
        unlabeledSpeakerCount: unlabeledSpeakerCount,
        applySpeaker: applySpeaker,
    applyTargetLangAll: applyTargetLangAll,
        restoreSpeaker: restoreSpeaker,
        segsBoundTo: segsBoundTo,
        loadSpeakerMap: loadSpeakerMap,
        saveSpeakerMap: saveSpeakerMap
    };
})();

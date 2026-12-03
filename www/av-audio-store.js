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
            total += (m.chars || []).length;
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
            (m.chars || []).forEach(function (c) { if (c && c.name) names.push(c.name); });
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
            iText = col('台词', 'text', 'line');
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
                text: iText >= 0 ? String(row[iText] || '') : ''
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
    function applySpeaker(marks, anchors, segs, card) {
        if (!card || !card.cardId) return { changed: 0, created: 0, replaced: 0, skipped: 0 };
        var changed = 0, created = 0, replaced = 0, skipped = 0;
        (segs || []).forEach(function (seg) {
            var ax = (anchors || {})[seg];
            if (!ax) { skipped++; return; }
            var before = segCharRef(marks, seg);
            var had = !!(before && before.chars && before.chars.length);
            upsertSegCharRef(marks, seg, [{
                cardId: card.cardId,
                name: card.name || '',
                global_desc: card.global_desc || '',
                prompt_extend: card.prompt_extend || ''
            }], { start_seconds: ax.start_seconds, duration: ax.duration });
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
            if (!m || !m.chars || !m.chars.length) return;
            var mine = m.chars.length === 1 && card && card.cardId &&
                m.chars[0].cardId === card.cardId;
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
            var m = segCharRef(marks, seg);
            if (m && (m.chars || []).some(function (c) { return c.cardId === cardId; })) out.push(seg);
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
        restoreSpeaker: restoreSpeaker,
        segsBoundTo: segsBoundTo,
        loadSpeakerMap: loadSpeakerMap,
        saveSpeakerMap: saveSpeakerMap
    };
})();

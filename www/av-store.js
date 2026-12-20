/* 摸鱼台 v45 —— AV 工作台存储适配层（音视频工程）
 *
 * 与 3D 工程的差异（方案 §3.2【D2/D4 已定】）：
 *   3D 工程把模型字节内容寻址落盘进工程目录；音视频工程媒体不进包
 *   （单源 300MB 级，v29 181MB 教训），只存：
 *     - folderUri：SAF 目录授权（takePersistableUriPermission 持久化）
 *     - files.json：文件清单快照（文件名/大小/mtime，排序后）
 *     - marks.json：标记（split / merge_prev / multiframe_ref）
 *
 * localStorage 键：
 *   av-registry    工程索引（name/mode/updatedAt）
 *   av-<名>-meta   工程元数据（mode/folderUri/fps/step 等）
 *   av-<名>-marks  标记数组（几 KB 级，localStorage 足够）
 *
 * 纯逻辑层（folderUri/清单/标记的读写与校验）与 UI 解耦，探针直接测。
 */
(function () {
    'use strict';

    var AS = window.__avAudioStore;   // F-02：音频专属存储规则

    var REG_KEY = 'av-registry';
    var MAX_MARKS = 2000;          // 防御性上限（正常量级几十个）

    /* ---------- 注册表（轻索引，仿 projects.js） ---------- */

    function emptyRegistry() {
        return { projects: [] };
    }

    function upsertProject(reg, entry) {
        if (!entry || !entry.name || !entry.mode) throw new Error('工程条目无效');
        if (entry.mode !== 'video' && entry.mode !== 'audio') throw new Error('模式无效: ' + entry.mode);
        var rest = (reg.projects || []).filter(function (p) { return p.name !== entry.name; });
        return { projects: [{
            name: entry.name,
            mode: entry.mode,
            updatedAt: entry.updatedAt || new Date().toISOString()
        }].concat(rest) };
    }

    function removeProject(reg, name) {
        return { projects: (reg.projects || []).filter(function (p) { return p.name !== name; }) };
    }

    function loadRegistry() {
        try {
            var raw = localStorage.getItem(REG_KEY);
            if (raw) {
                var r = JSON.parse(raw);
                if (r && Array.isArray(r.projects)) return r;
            }
        } catch (e) { /* 损坏当空 */ }
        return emptyRegistry();
    }

    function saveRegistry(reg) {
        try { localStorage.setItem(REG_KEY, JSON.stringify(reg)); } catch (e) { /* 配额满放弃 */ }
    }

    /* ---------- 工程元数据 ---------- */

    function metaKey(name) { return 'av-' + name + '-meta'; }
    function marksKey(name) { return 'av-' + name + '-marks'; }

    function emptyMeta(name, mode) {
        return {
            version: 1,
            name: name,
            mode: mode,                 // 'video' | 'audio'
            folderUri: null,            // SAF tree URI（持久授权）
            folderName: '',             // 展示用
            fps: null,                  // 视频工程：自动估算值（rVFC 采样），可手动修正
            fpsSource: null,            // 'auto' | 'manual'
            stepVideo: 1,               // 视频步进（帧）
            stepAudio: 0.05,            // 音频步进（秒）
            updatedAt: new Date().toISOString()
        };
    }

    function loadMeta(name) {
        try {
            var raw = localStorage.getItem(metaKey(name));
            if (raw) {
                var m = JSON.parse(raw);
                if (m && m.name === name && (m.mode === 'video' || m.mode === 'audio')) return m;
            }
        } catch (e) { /* 损坏当无 */ }
        return null;
    }

    function saveMeta(meta) {
        meta.updatedAt = new Date().toISOString();
        try { localStorage.setItem(metaKey(meta.name), JSON.stringify(meta)); } catch (e) { /* */ }
    }

    function deleteMeta(name) {
        try { localStorage.removeItem(metaKey(name)); localStorage.removeItem(marksKey(name)); } catch (e) { /* */ }
    }

    /* ---------- 文件清单（D2：纯文件名序 + 尾部标号解析） ---------- */

    /* 从文件名解析尾部标号：shot003.mp4 → 3；seg012.wav → 12；无标号 → null */
    function parseSeq(name) {
        var base = String(name || '').replace(/\.[^.]+$/, '');
        var m = base.match(/(\d+)$/);
        return m ? parseInt(m[1], 10) : null;
    }

    /* 显示段号：有标号用标号（去前导零），无标号 auto-N（1 起） */
    function segLabel(file, idx) {
        return file.seq != null ? String(file.seq) : 'auto-' + (idx + 1);
    }

    /* 目录条目 → 清单：只留媒体扩展名，自然排序（数字段按数值），分配序号 */
    var VIDEO_EXT = ['mp4', 'webm', 'mkv', 'mov', 'm4v'];
    /* 音频扩展名的唯一权威定义在 av-audio-store.js（AS.EXT）。
     * 以前这里复制了一份，改一处漏一处就是「看起来分开了、其实还是重复的」，
     * QA 2026-12-02 点名要求收掉。这里只引用，不再自己列一遍。 */
    /* 单一权威仍在 av-audio-store.js（AS.EXT），这里只做取用。
     * 但**不能硬依赖**：AS 没加载时如果直接 AS.EXT 会 TypeError，
     * 整个 av-store 连解析都过不去——一个模块的缺失不该让共享层全瘫。
     * 所以带回退字面量，且顺序与 AS.EXT 一致。 */
    var AUDIO_EXT = (AS && AS.EXT) ? AS.EXT : ['wav', 'mp3', 'flac', 'm4a', 'ogg', 'aac'];

    function mediaFilter(mode) {
        var exts = mode === 'audio' ? AUDIO_EXT : VIDEO_EXT;
        return function (name) {
            var m = String(name || '').toLowerCase().match(/\.([a-z0-9]+)$/);
            return m && exts.indexOf(m[1]) >= 0;
        };
    }

    /* 自然排序比较：分段数字/字母，'shot2' < 'shot10' */
    function naturalCmp(a, b) {
        var ra = String(a), rb = String(b), i = 0, j = 0;
        while (i < ra.length && j < rb.length) {
            var ca = ra.charCodeAt(i), cb = rb.charCodeAt(j);
            var da = ca >= 48 && ca <= 57, db = cb >= 48 && cb <= 57;
            if (da && db) {
                var s0 = i, t0 = j;
                while (i < ra.length && ra.charCodeAt(i) >= 48 && ra.charCodeAt(i) <= 57) i++;
                while (j < rb.length && rb.charCodeAt(j) >= 48 && rb.charCodeAt(j) <= 57) j++;
                var va = parseInt(ra.slice(s0, i), 10), vb = parseInt(rb.slice(t0, j), 10);
                if (va !== vb) return va - vb;
                if (i - s0 !== j - t0) return (i - s0) - (j - t0);   // 前导零短的在前
            } else {
                if (ca !== cb) return ca - cb;
                i++; j++;
            }
        }
        return (ra.length - i) - (rb.length - j);
    }

    /**
     * 由目录文件名数组构建清单。
     * @param {string[]} names 全部文件名
     * @param {string} mode 'video'|'audio'
     * @returns {Array} files: [{name, seq, label, size}]
     */
    function buildFileList(names, mode) {
        var keep = names.filter(mediaFilter(mode));
        keep.sort(naturalCmp);
        return keep.map(function (n, i) {
            return { name: n, seq: parseSeq(n), label: null, size: 0 };
        }).map(function (f, i) {
            f.label = segLabel(f, i);
            return f;
        });
    }

    /* ---------- 标记（r2/r3/r5 决议的数据结构） ---------- */

    /* 标记类型：
     *   split         { at } 段内秒（帧精确归档见 roundFrame）
     *   merge_prev    段级开关，标记固定挂片段开头（F1）
     *   multiframe_ref { frames: [帧号...] } 多帧参考（F3）
     * 不变量（F1）：同一段最多一个 merge_prev，且每段至多一个 merge 开关。
     */

    function emptyMarks() { return { version: 1, marks: [] }; }

    /* ---------- 角色打标（v53）：chars 存取 + char_ref ---------- */
    /* char_ref = { id, type:'char_ref', seg:<段label>, at:<段内秒>,
     *              chars:[{ cardId, name, global_desc, prompt_extend, mask }] }
     * v69（老板 2026-11-15 定）：orig_char_desc → global_desc、
     * dest_char_desc → prompt_extend。读老数据时兼容两个旧名。 */

    /* 老字段名兼容层：只读时用，写出去永远是 v69 新名 */
    function cGlobalDesc(c) {
        if (!c) return '';
        if (typeof c.global_desc === 'string') return c.global_desc;
        return typeof c.orig_char_desc === 'string' ? c.orig_char_desc : '';
    }
    function cPromptExtend(c) {
        if (!c) return '';
        if (typeof c.prompt_extend === 'string') return c.prompt_extend;
        return typeof c.dest_char_desc === 'string' ? c.dest_char_desc : '';
    }

    function charsKey(name) { return 'av-' + name + '-chars'; }

    function loadChars(name) {
        try {
            var raw = localStorage.getItem(charsKey(name));
            if (raw) {
                var c = JSON.parse(raw);
                if (c && c.schema === 'moyutai.charcards.v1' && Array.isArray(c.cards)) return c;
            }
        } catch (e) { /* */ }
        return { schema: 'moyutai.charcards.v1', orig_char_descs: [], dest_char_descs: [], cards: [] };
    }

    function saveChars(name, cards) {
        if (!cards || cards.schema !== 'moyutai.charcards.v1' || !Array.isArray(cards.cards)) throw new Error('角色卡数据无效');
        try { localStorage.setItem(charsKey(name), JSON.stringify(cards)); } catch (e) {
            throw new Error('角色卡保存失败（存储配额？）');
        }
    }

    function roundFrame2(at, fps) { return Math.round(at * fps); }

    function findCharRefAt(marks, seg, frame, fps) {
        var hit = null;
        (marks.marks || []).forEach(function (m) {
            if (m.type !== 'char_ref' || m.seg !== seg) return;
            if (roundFrame2(m.at, fps) === frame) hit = m;
        });
        return hit;
    }

    function upsertCharRef(marks, seg, at, chars) {
        var fps = 25; /* 由调用方传 fps 时精确；这里 marks 存秒，帧换算在导出 */
        var i, m;
        for (i = 0; i < marks.marks.length; i++) {
            m = marks.marks[i];
            if (m.type === 'char_ref' && m.seg === seg && Math.abs(m.at - at) < 1e-9) {
                m.chars = chars;
                return m;
            }
        }
        m = { id: 'cr-' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36), type: 'char_ref', seg: seg, at: at, chars: chars };
        marks.marks.push(m);
        return m;
    }

    function removeCharRef(marks, id) {
        var before = marks.marks.length;
        marks.marks = marks.marks.filter(function (m) { return !(m.type === 'char_ref' && m.id === id); });
        return marks.marks.length < before;
    }

    function loadMarks(name) {
        try {
            var raw = localStorage.getItem(marksKey(name));
            if (raw) {
                var m = JSON.parse(raw);
                if (m && Array.isArray(m.marks)) return m;
            }
        } catch (e) { /* */ }
        return emptyMarks();
    }

    function saveMarks(name, marks) {
        if (!marks || !Array.isArray(marks.marks)) throw new Error('标记数据无效');
        if (marks.marks.length > MAX_MARKS) throw new Error('标记数超上限 ' + MAX_MARKS);
        try { localStorage.setItem(marksKey(name), JSON.stringify(marks)); } catch (e) {
            throw new Error('标记保存失败（存储配额？）');
        }
    }

    /* 秒 → 帧号（fps 已知时帧精确归档；G1：一切判断帧精确） */
    function frameAt(sec, fps) {
        if (!fps || fps <= 0) return null;
        return Math.round(sec * fps);
    }

    /* 帧号 → 秒 */
    function secAtFrame(frame, fps) {
        if (!fps || fps <= 0) return 0;
        return frame / fps;
    }

    /* 播放条点选吸附（F2）：|t - mark.at| < 半帧（fps 已知）或 0.02s（音频/未知 fps）内吸附 */
    function snapT(t, marks, fps) {
        var tol = (fps && fps > 0) ? 0.5 / fps : 0.02;
        var best = null, bestD = Infinity;
        (marks || []).forEach(function (m) {
            if (m.type !== 'split' || typeof m.at !== 'number') return;
            var d = Math.abs(m.at - t);
            if (d < tol && d < bestD) { bestD = d; best = m; }
        });
        return best ? best.at : t;
    }

    /* 步进网格量化（G1/H2）：视频按帧网格、音频按 0.05s 网格翻转按钮状态 */
    function quantize(t, mode, fps, stepAudio) {
        if (mode === 'video' && fps > 0) {
            return secAtFrame(frameAt(t, fps), fps);
        }
        /* F-02：音频量化规则在 av-audio-store.js，默认步进也由它定义 */
        return AS.quantize(t, stepAudio);
    }

    /* 同段 merge 开关互斥（F1）：设置新 merge_prev 前清掉同段旧开关 */
    function normalizeMerge(marks, seg) {
        var found = null;
        marks.marks.forEach(function (m) {
            if (m.type === 'merge_prev' && m.seg === seg) found = m;
        });
        return found;
    }

    /* ---------- JSON 导出（R10，信封草案 v0 §3.5，P4 联调期定稿） ---------- */

    /**
     * 导出信封。降序排列（音视频助手要求：先切后面的段，镜号不平移）。
     * @param {object} meta 工程元数据
     * @param {object} marks 标记
     * @param {Array} files 清单（用于 target 解析与校验）
     */
    function buildExport(meta, marks, files) {
        /* v45n：moyutai.marks.v3——老板定稿结构：
         * 一视频一节点 { target, merge_prev?, points[] }；
         * points = 统一的点列表，split 与 multiframe 同级同构（type 区分），
         * split 多带 at_seconds（切点时刻，供秒级消费方），multiframe 只记帧号；
         * points 按 at_frame 升序，marks 按段号降序（从后往前切编号不移位）；
         * 同帧互斥兜底：split 优先，剔除同帧 multiframe。 */
        var byLabel = {};
        (files || []).forEach(function (f) { byLabel[f.label] = f; });
        var fps = meta.fps || 25;
        var nodes = {};
        var order = [];
        (marks.marks || []).forEach(function (m) {
            var f = byLabel[m.seg];
            if (!f) return;
            var name = f.name.replace(/\.[^.]+$/, '');
            var node = nodes[name];
            if (!node) {
                node = nodes[name] = { target: name, points: [] };
                order.push(node);
            }
            if (m.note && !node.note) node.note = m.note;
            if (m.type === 'merge_prev') { node.merge_prev = true; return; }
            if (m.type === 'char_ref') {
                /* v53：收集到段级暂存，order 组装后按帧挂载（见下方 mountChars） */
                if (!node._charRefs) node._charRefs = [];
                node._charRefs.push(m);
                /* v142：段级场景提升。UI（av-ui 段标记弹层 / 打标页普通帧）把段场景写在段级 char_ref
                 * （无 at）的 _sceneSel 上，但 v134 的导出只读 node._sceneSel——从没人写，段级场景一直进不了导出。
                 * 这里补上提升；带 at 的帧级 char_ref 不算段级。无 _sceneSel 时零输出差异。 */
                if (meta.mode !== 'audio' && m.at == null && m._sceneSel && !node._sceneSel) node._sceneSel = m._sceneSel;
                return;
            }
            if (m.type === 'split') {
                if (meta.mode === 'audio') {
                    /* v46/F-02：音频无帧概念，只写秒（at_seconds），不产出无意义的 at_frame。
                     * 具体规则移入 av-audio-store.js，这里只做分发。 */
                    node.points.push(AS.splitPoint(m.at));
                } else {
                var _spScene = m._sceneSel ? m._sceneSel[String(frameAt(m.at, fps))] : null;   /* v134 F-10 点级场景（未设不写） */
                var _sp = { type: 'split', at_frame: frameAt(m.at, fps), at_seconds: Number(m.at.toFixed(3)) };
                if (_spScene) _sp._sceneSel = _spScene;
                node.points.push(_sp);
                }
            } else if (m.type === 'multiframe_ref') {
                if (meta.mode === 'audio') {
                    /* F-07（QA 2026-12-02 P0）：音频不输出 multiframe。
                     * 理由不是「不好看」，而是这个字段现在没有任何消费方：
                     *   App 侧 av-audio-store.js 里 multiframe 出现 0 次；
                     *   PC 侧 scene_marks.py 遇到音频形态（无 at_frame）直接抛 ValueError；
                     *   audio_marks_remap.py 则静默丢弃 —— 连报告都不留。
                     * 也就是说，产出来只会被吃掉，而且是无声地吃掉。
                     *
                     * 但「静默过滤」和「静默丢弃」只是把问题挪了个位置，
                     * 所以这里必须留痕：节点上记 multiframe_dropped 计数（有才写）。 */
                    var nDrop = (m.secs || []).length;
                    if (nDrop > 0) {
                        node.multiframe_dropped = (node.multiframe_dropped || 0) + nDrop;
                    }
                } else {
            (m.frames || []).forEach(function (fr) {
                /* v134 F-10：点级场景（multiframe 点）——m._sceneSel[帧号]，未设不写 */
                var _mp = { type: 'multiframe', at_frame: fr };
                var _mpScene = m._sceneSel ? m._sceneSel[String(fr)] : null;
                if (_mpScene) _mp._sceneSel = _mpScene;
                node.points.push(_mp);
            });
                }
            }
        });
        order.forEach(function (node) {
            if (!node.merge_prev) delete node.merge_prev;
            if (!node.note) delete node.note;
            var keyOf = meta.mode === 'audio'
                ? AS.pointKey
                : function (pt) { return pt.at_frame != null ? pt.at_frame : 0; };
            node.points.sort(function (a, b) { return keyOf(a) - keyOf(b); });
            // 同刻互斥兜底：split 优先（音频按秒、视频按帧各自比对）
            var splitKeys = {};
            node.points.forEach(function (pt) { if (pt.type === 'split') splitKeys[keyOf(pt)] = true; });
            var seen = {};
            node.points = node.points.filter(function (pt) {
                var k0 = keyOf(pt);
                if (pt.type === 'multiframe' && splitKeys[k0]) return false;
                var k = pt.type + ':' + k0;
                if (seen[k]) return false;
                seen[k] = true;
                return true;
            });
        });
        /* 阶段 1 / F-18：音频节点带上段锚点（start_seconds + duration）。
         * 这是 PC 侧 audio_marks_remap.py 重挂标记的唯一定位依据，
         * 缺了它脚本只能退回「旧清单反查」，而重建后旧清单本身就不一定还在。
         * 视频节点不加这两个字段——视频用 at_frame 定位，多写反而让下游多一条判据要维护。 */
        if (meta.mode === 'audio') {
            var ax = AS.anchorsIndex(meta, marks);
            /* 注意键不一致：anchorsIndex 按段 label（auto-N / 数字）建索引，
             * 而导出节点的 target 是「去扩展名的文件名」。段 label 在音频里常常
             * 退化成 auto-N（seg001_vocals.wav 末尾是 vocals，parseSeq 拿不到数字），
             * 所以必须先把 label 换算成 target，否则锚点一个都挂不上。 */
            var axByTarget = {};
            var axOrigByTarget = {};   /* v121：CSV 清单原始台词（text/text_zh）随条目导出 */
            (files || []).forEach(function (f) {
                var a = ax[f.label];
                if (a) axByTarget[f.name.replace(/\.[^.]+$/, '')] = a;
                var raw = ((meta && meta.segAnchors) || {})[f.label];
                if (raw && (raw.text || raw.text_zh)) axOrigByTarget[f.name.replace(/\.[^.]+$/, '')] = { text: raw.text || '', text_zh: raw.text_zh || '' };
            });
            order.forEach(function (node) {
                var a = axByTarget[node.target];
                if (!a || a.start_seconds == null) return;
                node.start_seconds = a.start_seconds;
                if (a.duration != null) node.duration = a.duration;
            });
        }
        var seqOf = function (name) {
            var f = (files || []).filter(function (x) { return x.name.replace(/\.[^.]+$/, '') === name; })[0];
            return f ? (f.seq != null ? f.seq : -1) : -1;
        };
        /* v53：char_ref → 导出挂载（只增不改：无 char_ref 时零输出差异）
         * 规则：at 帧号 = 段首帧(0) → target.chars（merge_prev 段跳过）；
         *       与某 split/multiframe point 帧相同 → 挂该 point.chars；
         *       其余帧（无对应 point）→ 也挂 target.chars 但带 at_frame 字段。
         * mask 路径由 UI 层在导出前解析成相对路径后写入 entry.mask。 */
/* v134 MYT-0012 F-10：场景导出——UI 内部态（node._sceneSel / point._sceneSel）→ 正式字段。
 * 段级：node._sceneSel → node.scene；点级：point._sceneSel → point.scene。
 * 未设不写；写完清内部键（TC-930 反向纪律：清空即删字段不留痕）。
 * merge_prev 段（视频）首帧语义不变，段级场景照写（覆盖链：点 > 段 > 工程 > 无）。 */
order.forEach(function (node) {
    /* v149：音频工程不写段级/点级 scene（视频专属字段）。内部键照常清掉。 */
    if (node._sceneSel != null) {
        if (node._sceneSel && meta.mode !== 'audio') node.scene = node._sceneSel;
        delete node._sceneSel;
    }
    (node.points || []).forEach(function (pt) {
        if (pt._sceneSel != null) {
            if (pt._sceneSel && meta.mode !== 'audio') pt.scene = pt._sceneSel;
            delete pt._sceneSel;
        }
    });
});
        order.forEach(function (node) {
            if (!node._charRefs || !node._charRefs.length) { delete node._charRefs; return; }
            var refs = node._charRefs; delete node._charRefs;
            /* F-02/F-04：音频没有帧概念，挂载规则由 av-audio-store.js 定。
             * 旧实现让音频也走下面的帧逻辑，导出里会带 at_frame —— 音频工程里
             * 这个字段没有意义，还会让下游误判成视频产物。 */
            if (meta.mode === 'audio') {
                AS.mountChars(node, refs, axOrigByTarget);   /* v121：第三参=原始台词映射 */
                AS.mountText(node, refs);   /* v96：text_new/regen/text_src 透传，PC 才能读到 */
                return;
            }
            var mergePrev = !!node.merge_prev;
            refs.forEach(function (ref) {
                var fr = frameAt(ref.at, fps);
                var entries = (ref.chars || []).map(function (c) {
                    /* v69：导出字段名换成 global_desc / prompt_extend */
                    var e = { name: c.name, global_desc: cGlobalDesc(c), prompt_extend: cPromptExtend(c) };
                    if (c.mask) e.mask = c.mask;
                    return e;
                });
                if (!entries.length) return;
                if (fr === 0) {
                    if (mergePrev) return;               /* merge_prev 段无段级 chars（老板定稿） */
                    if (!node.chars) node.chars = entries;
                    return;
                }
                var pt = null;
                (node.points || []).some(function (p) {
                    var pf = p.type === 'split' ? p.at_frame : (p.type === 'multiframe' ? p.at_frame : -1);
                    if (pf === fr) { pt = p; return true; }
                    return false;
                });
                if (pt) { pt.chars = entries; }
                else {
                    /* 无对应 point：挂 target.chars，条目带 at_frame（保留帧信息） */
                    if (!node.chars) node.chars = [];
                    entries[0].at_frame = fr;
                    node.chars.push(entries[0]);
                }
            });
        });
        order.sort(function (a, b) { return seqOf(b.target) - seqOf(a.target); });
        /* F-07 留痕汇总：音频工程里若丢弃过多帧点，打一条日志，
         * 让「数据少了」这件事可查，而不是只在内存里一闪而过。 */
        var totalDropped = 0;
        order.forEach(function (n) { if (n.multiframe_dropped) totalDropped += n.multiframe_dropped; });
        if (meta.mode === 'audio' && totalDropped > 0) {
            try {
                console.log('[export] 音频已丢弃 ' + totalDropped + ' 个多帧点（F-07），涉及 ' +
                    order.filter(function (n) { return n.multiframe_dropped; }).length + ' 段');
            } catch (e) { /* */ }
        }
        var outDoc = {
            schema: 'moyutai.marks.v3',
            mode: meta.mode,
            source_dir: meta.folderName || '',
            fps: meta.mode === 'video' ? fps : undefined,
            based_on: 'moyutai v45',
            marks: order
        };
        /* v96：目标语言（老板 2026-12-04）。音频工程且设置了才写，不编造默认值。 */
        if (meta.mode === 'audio' && meta.target_lang) outDoc.target_language = meta.target_lang;
        /* v134 MYT-0012 R1：场景三层导出（未设不写，同 merge_prev 纪律）。
         * 顶层 scene_group = 绑定的场景组名；顶层 scene = 工程默认图名。
         * 段级/点级 scene 由打标链路写进 node/point（见 mountChars 后的 sceneMount）。 */
        /* v149 老板 12-18 21:44：音频工程没有任何场景概念——仅视频工程写 scene_group/scene。
         * meta 里残留的 sceneGroupRef/sceneDefault（历史数据）在音频模式下不输出。 */
        if (meta.mode !== 'audio' && meta.sceneGroupRef && window.ASSETS) {
            var sgName = window.ASSETS.nameOf(meta.sceneGroupRef);
            if (sgName) outDoc.scene_group = sgName;
            if (meta.sceneDefault) outDoc.scene = meta.sceneDefault;
        }
        /* v122 老板 12-11 ：视频工程导出设置（分段帧数/分辨率/画面比例），随 marks.json 交给 PC 端消费。
         * v131 老板 12-12 ：无条件导出——之前「非 follow 才写」导致 settings 整块缺席，
         * PC 无法区分「没设置」和「故意跟随」；且 exportSettings 缺失时用 exportCfg() 默认值兜底
         * （App 设置页显示什么，导出就是什么，老板 12-12 定）。 */
        if (meta.mode === 'video') {
            var es = meta.exportSettings || {};
            var segFrames = Number(es.seg_frames) > 0 ? Number(es.seg_frames) : null;
            if (!segFrames) {
                /* 兜底：meta 里没有有效设置时取 UI 默认（v122 exportCfg 同源） */
                try {
                    var esd = (typeof window !== 'undefined' && window.__avExportCfg) ? window.__avExportCfg() : null;
                    if (esd && Number(esd.seg_frames) > 0) segFrames = Number(esd.seg_frames);
                } catch (eX) { /* */ }
            }
            /* v132 老板 12-12 ：续接帧数 overlap_frames 一起导（scail2=refframe，viggle=overlap_frames） */
            var ovl = Number(es.overlap_frames) > 0 ? Number(es.overlap_frames) : null;
            if (!ovl) {
                try {
                    var esd2 = (typeof window !== 'undefined' && window.__avExportCfg) ? window.__avExportCfg() : null;
                    if (esd2 && Number(esd2.overlap_frames) > 0) ovl = Number(esd2.overlap_frames);
                } catch (eY) { /* */ }
            }
            outDoc.settings = {
                seg_frames: segFrames || 90,
                overlap_frames: ovl || 15,
                resolution: es.resolution || '480p',
                aspect: es.aspect || 'follow'
            };
        }
        return outDoc;
    }
    /* ---------- 校验工程名（复用 3D 侧规则） ---------- */

    function validateProjectName(name) {
        var n = (name || '').trim();
        if (!n) return { ok: false, reason: '工程名不能为空' };
        if (n.length > 50) return { ok: false, reason: '工程名过长（最多 50 字符）' };
        if (/[/\\:*?"<>|]/.test(n)) return { ok: false, reason: '工程名不能包含 / \\ : * ? " < > |' };
        return { ok: true, name: n };
    }

    /* ---------- F-19：外部重建检测（阶段 0.5） ----------
     *
     * 问题：PC 侧用 audio_man split/merge 重切后，`切分清单.csv` 变了，
     * 但 App 里已有的标记还挂在旧段号上。不做检测的话，用户重开工程
     * 看到的是一批「看似正常实则错位」的标记，比报错危险得多。
     *
     * 做法：段指纹 = 每段「起点秒」拼成的字符串（不含段号，因为重切后段号会变）。
     * 载入时比对指纹：一致 → 静默；不一致 → 提示并给出 PC 侧脚本名。
     *
     * 原则（需求 F-19）：**只提示，不自动改数据、不静默通过**。
     * 理由：错位判断需要人拿主意，自动改会把用户打好的标弄丢。
     * 容差 0.02s 与 PC 侧 remap 脚本保持一致，否则两边会互相不认。
     */

    var SEG_TOL = 0.02;

    /* 浮点比较余量：0.02 = 0.020000000000000018 这种误差必须吸收掉，
     * 否则「恰好等于容差」会被判成超差（QA 实测 3.000→3.020 误报 rebuilt）。 */
    var TOL_EPS = 1e-9;

    /**
     * 当前文件的段指纹（只看起点秒，3 位小数）。
     * @param {Array} files buildFileList 的结果
     * @param {function} startOf (file, idx) => 秒；音频/视频各自实现
     */
    function segSignature(files, startOf) {
        return (files || []).map(function (f, i) {
            var v = startOf(f, i);
            return v == null ? '?' : Number(v).toFixed(3);
        }).join(',');
    }

    /**
     * 指纹是否可用（能拿来做判定）。
     *
     * 为什么需要这层：音频段的起点秒要等 F-18 把 start_seconds 写进 marks 才有；
     * 在那之前每个段都是 '?'。旧实现把 '?' 当「相等」跳过，于是
     * 「段数不变、起点整体平移」这种 F-19 专门要抓的场景会永远判 same 而不报警——
     * 看着有功能，实际是个哑弹（QA 2026-12-02 实测 28 段工程 0/73 有这个字段）。
     *
     * 现在把「拿不到数据」和「数据一致」严格分开：拿不到就明确说无法判定，
     * 不写指纹、不静默通过。
     */
    function sigUsable(sig) {
        if (!sig) return false;
        var parts = String(sig).split(',');
        if (!parts.length) return false;
        for (var i = 0; i < parts.length; i++) {
            var p = String(parts[i]).trim();
            if (p === '' || p === '?' || p === 'NaN') return false;
            if (!isFinite(parseFloat(p))) return false;
        }
        return true;
    }

    /** 两条指纹是否等价（数量相同 + 每段起点秒在容差内）。任一不可用即不相等。 */
    function sigEqual(a, b, tol) {
        if (!sigUsable(a) || !sigUsable(b)) return false;
        tol = tol == null ? SEG_TOL : tol;
        var A = String(a).split(','), B = String(b).split(',');
        if (A.length !== B.length || !A.length) return false;
        for (var i = 0; i < A.length; i++) {
            /* <= tol 算命中，与 PC 侧 audio_marks_remap 的判法对齐；
             * 加 TOL_EPS 吸收浮点误差 */
            if (Math.abs(parseFloat(A[i]) - parseFloat(B[i])) > tol + TOL_EPS) return false;
        }
        return true;
    }

    /**
     * 比对工程记录的指纹与当前清单指纹，返回处置建议。
     * @returns {{ok:boolean, kind:string, msg:string, detail?:object}}
     *   ok=true  指纹一致（或工程从未记录指纹，属首次加载，不报）
     *   kind: 'same' | 'first' | 'rebuilt' | 'count' | 'unknown'
     */
    function checkExternalRebuild(meta, files, startOf) {
        var cur = segSignature(files, startOf);

        /* 当前指纹拿不全（段起点秒缺失）→ 无法判定。
         * 不能返回 same：same 会让调用方以为「一切正常」而静默，正是要避免的。
         * 也不能返回 first：first 会触发写指纹，把一堆 '?' 存进去，以后更难救。 */
        if (!sigUsable(cur)) {
            return { ok: false, kind: 'unknown', cur: cur,
                     msg: '无法比对段起点：还没拿到各段起点秒（常见原因：关联的分镜/切分清单里没有起点秒列）。不影响打标与导出',
                     reason: 'current_unusable' };
        }

        if (!meta || !meta.segSig) {
            return { ok: true, kind: 'first', cur: cur,
                     msg: '首次加载，已记录段指纹' };
        }

        /* 存下来的指纹本身是脏的（旧版本写进去的 '?'/NaN）→ 无法判定，
         * 但这次有可用数据，允许重新 stamp 覆盖。 */
        if (!sigUsable(meta.segSig)) {
            return { ok: false, kind: 'unknown', cur: cur,
                     msg: '工程内的旧段指纹不可用，已重新记录',
                     reason: 'stored_unusable', restamp: true };
        }

        var A = String(meta.segSig).split(','), B = String(cur).split(',');
        if (sigEqual(meta.segSig, cur)) {
            return { ok: true, kind: 'same', cur: cur, msg: '' };
        }
        if (A.length !== B.length) {
            return { ok: false, kind: 'count', cur: cur,
                     was: A.length, now: B.length,
                     msg: '清单段数已变（' + A.length + ' → ' + B.length + '），'
                        + '工程内标记可能错位' };
        }
        var moved = 0;
        for (var i = 0; i < A.length; i++) {
            if (Math.abs(parseFloat(A[i]) - parseFloat(B[i])) > SEG_TOL + TOL_EPS) moved++;
        }
        return { ok: false, kind: 'rebuilt', cur: cur, was: A.length, now: B.length,
                 moved: moved,
                 msg: '清单已被外部重建（' + moved + '/' + A.length + ' 段起点变化），'
                    + '标记可能错位' };
    }

    /**
     * 把当前指纹写回 meta（首次加载或用户确认对齐后调用）。
     * 指纹不可用时不写——宁可不记，也不要存一堆 '?' 进去冒充「已记录」。
     */
    function stampSegSig(meta, files, startOf) {
        if (!meta) return meta;
        var sig = segSignature(files, startOf);
        if (!sigUsable(sig)) {
            meta.segSigSkipped = 'unusable';
            return meta;
        }
        meta.segSig = sig;
        meta.segSigAt = new Date().toISOString();
        delete meta.segSigSkipped;
        return meta;
    }

    window.__avLogic = {
        REG_KEY: REG_KEY,
        emptyRegistry: emptyRegistry,
        upsertProject: upsertProject,
        removeProject: removeProject,
        loadRegistry: loadRegistry,
        saveRegistry: saveRegistry,
        emptyMeta: emptyMeta,
        loadMeta: loadMeta,
        saveMeta: saveMeta,
        deleteMeta: deleteMeta,
        parseSeq: parseSeq,
        segLabel: segLabel,
        buildFileList: buildFileList,
        naturalCmp: naturalCmp,
        mediaFilter: mediaFilter,
        VIDEO_EXT: VIDEO_EXT,
        AUDIO_EXT: AUDIO_EXT,
        emptyMarks: emptyMarks,
        loadMarks: loadMarks,
        saveMarks: saveMarks,
        loadChars: loadChars,
        saveChars: saveChars,
        findCharRefAt: findCharRefAt,
        upsertCharRef: upsertCharRef,
        removeCharRef: removeCharRef,
        frameAt: frameAt,
        secAtFrame: secAtFrame,
        snapT: snapT,
        quantize: quantize,
        normalizeMerge: normalizeMerge,
        buildExport: buildExport,
        validateProjectName: validateProjectName,
        SEG_TOL: SEG_TOL,
        segSignature: segSignature,
        sigUsable: sigUsable,
        sigEqual: sigEqual,
        checkExternalRebuild: checkExternalRebuild,
        stampSegSig: stampSegSig,
        /* 阶段 1：音频段级标签（转发 av-audio-store.js，视频侧不受影响） */
        segCharRef: function (marks, seg) { return AS.segCharRef(marks, seg); },
        /* v94 区间模型：一段一人，多角色只来自分割点切出的区间 */
        splitAts: function (marks, seg, dur) { return AS.splitAts(marks, seg, dur); },
        segRanges: function (marks, seg, dur) { return AS.segRanges(marks, seg, dur); },
        rangeAt: function (ranges, t) { return AS.rangeAt(ranges, t); },
        segRangeList: function (marks, seg, dur) { return AS.segRangeList(marks, seg, dur); },
        setRangeChar: function (marks, seg, at, card, anchor) { return AS.setRangeChar(marks, seg, at, card, anchor); },
        segHasChar: function (marks, seg, dur) { return AS.segHasChar(marks, seg, dur); },
        pruneRanges: function (marks, seg, dur) { return AS.pruneRanges(marks, seg, dur); },
        upsertSegCharRef: function (marks, seg, chars, anchor) { return AS.upsertSegCharRef(marks, seg, chars, anchor); },
        removeSegCharRef: function (marks, seg) { return AS.removeSegCharRef(marks, seg); },
        migrateCharRefs: function (marks) { return AS.migrateCharRefs(marks); },
        clearLabelsOnSplit: function (marks, seg) { return AS.clearLabelsOnSplit(marks, seg); },
        dropLabelsOnMerge: function (marks, seg) { return AS.dropLabelsOnMerge(marks, seg); },
        anchorsFromCsv: function (text, files) { return AS.anchorsFromCsv(text, files); },
        anchorsIndex: function (meta, marks) { return AS.anchorsIndex(meta, marks); },
        /* 阶段 2（F-10）：说话人自动绑定。这里必须逐个转发——
         * UI 侧统一走 L（__avLogic），不直接碰 __avAudioStore；
         * 漏转发就在弹层里变成 undefined，而且是在 S.meta 判断之后才炸，
         * 点击看起来就是「没反应」，很难定位。 */
        speakersIndex: function (anchors, map) { return AS.speakersIndex(anchors, map); },
        unlabeledSpeakerCount: function (anchors) { return AS.unlabeledSpeakerCount(anchors); },
        applySpeaker: function (marks, anchors, segs, card) { return AS.applySpeaker(marks, anchors, segs, card); },
        restoreSpeaker: function (marks, anchors, segs, card) { return AS.restoreSpeaker(marks, anchors, segs, card); },
        segsBoundTo: function (marks, segs, cardId) { return AS.segsBoundTo(marks, segs, cardId); },
        loadSpeakerMap: function (name) { return AS.loadSpeakerMap(name); },
        saveSpeakerMap: function (name, map) { return AS.saveSpeakerMap(name, map); }
    };
})();

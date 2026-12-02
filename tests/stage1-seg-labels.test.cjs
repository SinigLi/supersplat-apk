/* 阶段 1 单测：段级标签 + 段锚点（F-04 / F-05 / F-06 / F-07 / F-18）
 *
 * 这一套的重点是「音频改了、视频没被牵连」。
 * 所以每个音频用例都配一个视频对照用例，跑的是同一批函数的不同分支。
 *
 * 同时覆盖 F-18 的真账：段锚点必须真的写进导出，否则 F-19 的指纹永远拿不到数据，
 * 那就是 QA 首轮抓到的「哑弹」重演。
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const WWW = path.join(__dirname, '..', 'www');

const store = {};
const sb = {
    window: {},
    localStorage: {
        getItem: (k) => (k in store ? store[k] : null),
        setItem: (k, v) => { store[k] = String(v); },
        removeItem: (k) => { delete store[k]; },
        key: (i) => Object.keys(store)[i] || null,
    },
    console, Date, Math, Number, String, JSON, Object, Array, isFinite,
};
sb.window = sb;
sb.localStorage.length = 0;
vm.createContext(sb);

vm.runInContext(fs.readFileSync(path.join(WWW, 'storyboard.js'), 'utf8'), sb);
vm.runInContext(fs.readFileSync(path.join(WWW, 'av-audio-store.js'), 'utf8'), sb);
vm.runInContext(fs.readFileSync(path.join(WWW, 'av-store.js'), 'utf8'), sb);

const AS = sb.window.__avAudioStore;
const L = sb.window.__avLogic;
if (!AS) { console.error('FAIL: __avAudioStore 未挂载'); process.exit(1); }
if (!L) { console.error('FAIL: __avLogic 未挂载'); process.exit(1); }

let pass = 0, fail = 0;
const fails = [];
function ok(name, cond, detail) {
    if (cond) { pass++; console.log('  PASS ' + name); }
    else { fail++; fails.push(name); console.log('  FAIL ' + name + (detail ? '  | ' + detail : '')); }
}

/* 真实音频文件命名：seg001_vocals.wav → parseSeq 末尾是 vocals，取不到数字 → label = auto-N */
const AUDIO_NAMES = [
    'seg001_vocals.wav', 'seg002_vocals.wav', 'seg003_vocals.wav',
    'seg004_vocals.wav', 'seg005_vocals.wav',
];
const audioFiles = L.buildFileList(AUDIO_NAMES, 'audio');
const audioMeta = { name: 'a1', mode: 'audio', folderName: 'vocals' };

/* ================= A. F-04 段级：一段一条，重复写覆盖 ================= */
console.log('\n[A] F-04 段级标签');
{
    const marks = L.emptyMarks();
    const seg = audioFiles[0].label;
    L.upsertSegCharRef(marks, seg, [{ name: '甲', global_desc: 'A', prompt_extend: 'a' }], { start_seconds: 19.983, duration: 3.05 });
    ok('写入后本段一条', marks.marks.filter(m => m.type === 'char_ref').length === 1);
    const m1 = L.segCharRef(marks, seg);
    ok('带 start_seconds', m1.start_seconds === 19.983, String(m1 && m1.start_seconds));
    ok('带 duration', m1.duration === 3.05, String(m1 && m1.duration));
    ok('不带 at', m1.at === undefined);

    /* 再写一次：段级语义是覆盖，不是追加 */
    L.upsertSegCharRef(marks, seg, [{ name: '乙' }], { start_seconds: 19.983, duration: 3.05 });
    ok('重复写不新增条目', marks.marks.filter(m => m.type === 'char_ref').length === 1);
    const m2 = L.segCharRef(marks, seg);
    ok('重复写覆盖 chars', m2.chars.length === 1 && m2.chars[0].name === '乙');

    /* 拿不到锚点时不编造 */
    const marks2 = L.emptyMarks();
    L.upsertSegCharRef(marks2, seg, [{ name: '丙' }], null);
    const m3 = L.segCharRef(marks2, seg);
    ok('无锚点时不写 start_seconds', m3.start_seconds === undefined, String(m3 && m3.start_seconds));
}

/* ================= B. 音频导出：段级 chars 挂 target，不写 at_frame/at_seconds ================= */
console.log('\n[B] F-04 音频导出形态');
{
    const marks = L.emptyMarks();
    const seg = audioFiles[0].label;
    L.upsertSegCharRef(marks, seg, [{ name: '女主', global_desc: 'g', prompt_extend: 'p' }],
        { start_seconds: 19.983, duration: 3.05 });
    const out = L.buildExport(audioMeta, marks, audioFiles);
    const node = out.marks.find(n => n.target === 'seg001_vocals');
    ok('导出 target 是真文件名', !!node, out.marks.map(n => n.target).join(','));
    ok('段级 chars 挂 node.chars', !!(node && node.chars && node.chars.length === 1));
    ok('chars 带 global_desc/prompt_extend',
        !!(node && node.chars[0].global_desc === 'g' && node.chars[0].prompt_extend === 'p'));
    const str = JSON.stringify(out);
    ok('音频导出不含 at_frame', str.indexOf('at_frame') < 0);
    ok('音频导出不含 at_seconds 于 chars', !node.chars[0].hasOwnProperty('at_seconds'));
    /* F-18：节点必须带锚点 */
    ok('F-18 节点带 start_seconds', node.start_seconds === 19.983, String(node.start_seconds));
    ok('F-18 节点带 duration', node.duration === 3.05, String(node.duration));
    ok('音频导出不带 fps', out.fps === undefined);
}

/* ================= C. F-18 锚点来源优先级：清单 > 标记 ================= */
console.log('\n[C] F-18 锚点优先级');
{
    const seg = audioFiles[1].label;
    const meta = Object.assign({}, audioMeta, {
        segAnchors: {},
    });
    meta.segAnchors[seg] = { start_seconds: 24.033, duration: 2.3 };
    const marks = L.emptyMarks();
    L.upsertSegCharRef(marks, seg, [{ name: 'x' }], { start_seconds: 999, duration: 1 });
    const idx = AS.anchorsIndex(meta, marks);
    ok('清单压过标记', idx[seg].start_seconds === 24.033, JSON.stringify(idx[seg]));

    /* 清单没了才退到标记 */
    const meta2 = Object.assign({}, audioMeta, { segAnchors: null });
    const idx2 = AS.anchorsIndex(meta2, marks);
    ok('清单缺失时用标记兜底', idx2[seg].start_seconds === 999, JSON.stringify(idx2[seg]));
}

/* ================= D. F-05 分割清空标签 ================= */
console.log('\n[D] F-05 分割后清空');
{
    const marks = L.emptyMarks();
    const seg = audioFiles[0].label;
    L.upsertSegCharRef(marks, seg, [{ name: '甲' }], { start_seconds: 1, duration: 2 });
    const r = L.clearLabelsOnSplit(marks, seg);
    ok('返回被清的段', !!(r && r.seg === seg));
    ok('报告清掉的角色数', r.chars === 1);
    ok('该段标签已不存在', L.segCharRef(marks, seg) === null);
    ok('重复清空返回 null', L.clearLabelsOnSplit(marks, seg) === null);
}

/* ================= E. F-06 合并丢后段、留前段 ================= */
console.log('\n[E] F-06 合并保留前段');
{
    const marks = L.emptyMarks();
    const prevSeg = audioFiles[0].label;
    const curSeg = audioFiles[1].label;
    L.upsertSegCharRef(marks, prevSeg, [{ name: '前段角色' }], { start_seconds: 1, duration: 2 });
    L.upsertSegCharRef(marks, curSeg, [{ name: '后段角色' }], { start_seconds: 5, duration: 2 });
    const d = L.dropLabelsOnMerge(marks, curSeg);
    ok('报告被丢的名字', !!(d && d.names.length === 1 && d.names[0] === '后段角色'), JSON.stringify(d));
    ok('后段标签已删', L.segCharRef(marks, curSeg) === null);
    ok('前段标签仍在', !!(L.segCharRef(marks, prevSeg) && L.segCharRef(marks, prevSeg).chars[0].name === '前段角色'));
}

/* ================= F. 旧数据迁移：带 at 的时刻级 → 段级 ================= */
console.log('\n[F] 旧数据兼容');
{
    const marks = { version: 1, marks: [
        { id: 'cr1', type: 'char_ref', seg: 'auto-1', at: 0.5, chars: [{ name: '甲' }] },
        { id: 'cr2', type: 'char_ref', seg: 'auto-1', at: 1.5, chars: [{ name: '乙' }] },
        { id: 'cr3', type: 'char_ref', seg: 'auto-1', at: 2.5, chars: [{ name: '丙' }] },
        { id: 'sp', type: 'split', seg: 'auto-1', at: 3 },
    ] };
    const r = L.migrateCharRefs(marks);
    const left = marks.marks.filter(m => m.type === 'char_ref');
    ok('同段归并成一条', left.length === 1, 'left=' + left.length);
    ok('取最后一条（丙）', left[0].chars[0].name === '丙', JSON.stringify(left[0].chars));
    ok('丢弃计数正确', r.dropped === 2, JSON.stringify(r));
    ok('迁移后不带 at', left[0].at === undefined);
    ok('旧数据无锚点时不编造 start_seconds', left[0].start_seconds === undefined);
    ok('split 未被误伤', marks.marks.some(m => m.type === 'split' && m.at === 3));
}

/* ================= G. 视频侧零回归 ================= */
console.log('\n[G] 视频侧不受影响');
{
    const vMeta = { name: 'v1', mode: 'video', folderName: 'clips', fps: 25 };
    const vFiles = [
        { name: '001.mp4', label: '001', seq: 1 },
        { name: '002.mp4', label: '002', seq: 2 },
    ];
    const marks = { version: 1, marks: [
        { id: 'cr1', type: 'char_ref', seg: '001', at: 0, chars: [{ name: '甲', orig_char_desc: 'o', dest_char_desc: 'd' }] },
        { id: 'sp1', type: 'split', seg: '001', at: 3.0 },
        { id: 'cr2', type: 'char_ref', seg: '001', at: 3.0, chars: [{ name: '乙' }] },
    ] };
    const out = L.buildExport(vMeta, marks, vFiles);
    const n1 = out.marks.find(n => n.target === '001');
    ok('视频段首帧挂 node.chars', !!(n1.chars && n1.chars.length === 1), JSON.stringify(n1.chars));
    ok('视频成对帧号挂 point.chars', !!(n1.points.some(p => p.at_frame === 75 && p.chars && p.chars.length)),
        JSON.stringify(n1.points));
    ok('视频导出仍带 at_frame', JSON.stringify(out).indexOf('at_frame') >= 0);
    ok('视频节点不加 start_seconds', n1.start_seconds === undefined);
    ok('视频 fps 保留', out.fps === 25);

    /* clearLabelsOnSplit 不认 mode，它只是「按段删 char_ref」。
     * 这是刻意的：函数保持纯粹，是否该调由 UI 层按 mode 决定。
     * 这条用例锁的就是这个约定——若哪天函数自己加 mode 判断，这里会红。 */
    /* 用结构化比对，不比字符串：console 的编码会干扰肉眼判断，
     * 而且这里真正要锁的是「char_ref 还在、数量没变、split 没动」。 */
    function charRefCount(ms) { return ms.marks.filter(x => x.type === 'char_ref').length; }
    const cntBefore = charRefCount(marks);
    const splitBefore = marks.marks.filter(x => x.type === 'split').length;
    ok('调用前 char_ref 2 条', cntBefore === 2, String(cntBefore));
    ok('调用前 split 1 条', splitBefore === 1, String(splitBefore));
    const r = L.clearLabelsOnSplit(marks, '001');
    ok('clearLabelsOnSplit 按段删全部（本次 2 条）', !!(r && r.chars === 2), JSON.stringify(r));
    ok('清空后 char_ref 归零', charRefCount(marks) === 0, String(charRefCount(marks)));
    ok('清空后 split 仍在', marks.marks.filter(x => x.type === 'split').length === 1);
    /* UI 层只在 audio 模式调用它，这条由 v78 探针守 */
    ok('视频导出在清空调用后仍可构建', !!L.buildExport(vMeta, { version: 1, marks: [
        { id: 'cr1', type: 'char_ref', seg: '001', at: 0, chars: [{ name: '甲' }] }
    ] }, vFiles));
}

/* ================= H. 切分清单 CSV → 锚点 ================= */
console.log('\n[H] F-18 CSV 解析');
{
    const csv = [
        '段号,起点时间码,终点时间码,起点秒,终点秒,时长秒,人声片段,背景片段,原声片段,说话人,台词',
        '001,00:00:19.983,00:00:23.033,19.983,23.033,3.050,audio/vocals/seg001_vocals.wav,audio/bgm/seg001_bgm.wav,audio/original/seg001_original.wav,S01,やり方さえわかっちゃえば簡単なもんだね',
        '002,00:00:24.033,00:00:26.333,24.033,26.333,2.300,audio/vocals/seg002_vocals.wav,audio/bgm/seg002_bgm.wav,audio/original/seg002_original.wav,S02,"これなら, 負ける気がしないわ"',
        '003,00:00:43.617,00:00:46.733,43.617,46.733,3.116,audio/vocals/seg003_vocals.wav,audio/bgm/seg003_bgm.wav,audio/original/seg003_original.wav,S01,あげるよ',
    ].join('\r\n');

    const r = L.anchorsFromCsv(csv, audioFiles);
    ok('解析成功', r.ok === true, r.reason || '');
    ok('三段都匹配上', Object.keys(r.anchors).length === 3, JSON.stringify(Object.keys(r.anchors)));
    const a1 = r.anchors[audioFiles[0].label];
    ok('第一段起点秒', a1 && a1.start_seconds === 19.983, String(a1 && a1.start_seconds));
    ok('第一段时长', a1 && a1.duration === 3.05, String(a1 && a1.duration));
    ok('说话人取出', a1 && a1.speaker === 'S01', String(a1 && a1.speaker));
    ok('台词取出', a1 && a1.text.indexOf('やり方') === 0);
    const a2 = r.anchors[audioFiles[1].label];
    ok('引号内逗号不被切错', a2 && a2.text.indexOf('これなら, 負ける') === 0, a2 && a2.text);
    ok('label 与 buildFileList 对齐（auto-N）', audioFiles[0].label === 'auto-1', audioFiles[0].label);

    /* 按列名而不是下标：列序变了也要能读 */
    const csv2 = '起点秒,时长秒,人声片段,段号\n5.5,1.2,audio/vocals/seg001_vocals.wav,001\n';
    const r2 = L.anchorsFromCsv(csv2, audioFiles);
    ok('列序打乱仍能解析', r2.ok && r2.anchors[audioFiles[0].label].start_seconds === 5.5,
        JSON.stringify(r2.anchors));

    /* 缺列要说清楚，不能静默返回空 */
    const r3 = L.anchorsFromCsv('段号,人声片段\n001,a.wav\n', audioFiles);
    ok('缺起点秒列 → 明确失败', r3.ok === false && /起点秒/.test(r3.reason), r3.reason);

    /* 清单里有、目录里没有的段，要列进 unmatched 而不是硬塞。
     * QA P1 之后语义变了：一条都对不上 → ok:false（见 [J] 组），
     * 但 unmatched 仍要老实列出来，否则用户不知道差在哪一段。 */
    const csv4 = '段号,起点秒,时长秒,人声片段\n009,9.9,1,x/seg009_vocals.wav\n';
    const r4 = L.anchorsFromCsv(csv4, audioFiles);
    ok('对不上的段进 unmatched', r4.unmatched.length === 1 && Object.keys(r4.anchors).length === 0,
        JSON.stringify(r4));
    ok('零匹配同步报 ok:false', r4.ok === false, String(r4.ok));
}

/* ================= I. F-07 音频不产 multiframe（QA P0 复核） =================
 *
 * 这一组原来写的是恒真断言（`x >= 0 || x < 0`），等于什么都没验。
 * QA 指出音频 multiframe 在 remap 里被静默吃掉之后，这里改成验真行为：
 * 音频导出必须一个 multiframe 都不含，且丢弃数要留痕可查。
 */
console.log('\n[I] F-07 音频不产 multiframe');
{
    const seg = audioFiles[0].label;
    const marks = { version: 1, marks: [
        { id: 'm1', type: 'multiframe_ref', seg: seg, secs: [0.5, 1.5] },
        { id: 'm2', type: 'split', seg: seg, at: 1.0 },
    ] };
    const out = L.buildExport(audioMeta, marks, audioFiles);
    const str = JSON.stringify(out);
    const node = out.marks.find(n => n.target === 'seg001_vocals');
    ok('音频导出不含 multiframe 条目', str.indexOf('multiframe"') < 0, str.slice(0, 240));
    ok('音频导出不含 at_frame', str.indexOf('at_frame') < 0);
    ok('丢弃数留痕 multiframe_dropped = 2', node && node.multiframe_dropped === 2,
        String(node && node.multiframe_dropped));
    ok('音频 split 只写秒', node.points.every(p => p.type !== 'split' || p.at_frame === undefined));
    ok('split 点仍在（不是把点全丢了）', node.points.some(p => p.type === 'split' && p.at_seconds === 1));

    /* 没有 multiframe 的工程不该凭空多出这个字段 */
    const clean = L.buildExport(audioMeta,
        { version: 1, marks: [{ id: 's1', type: 'split', seg: seg, at: 2 }] }, audioFiles);
    const cleanNode = clean.marks.find(n => n.target === 'seg001_vocals');
    ok('无多帧点时不留空字段', cleanNode.multiframe_dropped === undefined);

    /* 视频侧不受影响：同一份 marks 在视频模式仍按帧产出 */
    const vMeta2 = { name: 'v', mode: 'video', folderName: 'clips', fps: 25 };
    const vFiles2 = [{ name: '001.mp4', label: seg, seq: 1 }];
    const vOut = L.buildExport(vMeta2, { version: 1, marks: [
        { id: 'v1', type: 'multiframe_ref', seg: seg, frames: [10, 40] }
    ] }, vFiles2);
    const vStr = JSON.stringify(vOut);
    ok('视频导出仍带 multiframe', vStr.indexOf('multiframe') >= 0);
    ok('视频导出不看 multiframe_dropped', vStr.indexOf('multiframe_dropped') < 0);
}

/* ================= J. QA P1：段号兜底必须对真实命名生效 ================= */
console.log('\n[J] 段号兜底（QA P1）');
{
    /* QA 的原样复现：只有「段号,起点秒」两列，没有「人声片段」列 */
    const csv = '段号,起点秒\n1,19.983\n2,24.033\n';
    const r = L.anchorsFromCsv(csv, audioFiles);
    ok('无量名片段列时兜底生效', r.ok === true && Object.keys(r.anchors).length === 2, JSON.stringify(r));
    ok('兜底取到第 1 段起点秒',
        r.anchors[audioFiles[0].label] && r.anchors[audioFiles[0].label].start_seconds === 19.983,
        JSON.stringify(r.anchors));
    ok('兜底取到第 2 段起点秒',
        r.anchors[audioFiles[1].label] && r.anchors[audioFiles[1].label].start_seconds === 24.033);

    /* 「有行但零匹配」必须报失败，不能 ok:true 骗上层 */
    const csv2 = '段号,起点秒\n901,1.1\n902,2.2\n';
    const r2 = L.anchorsFromCsv(csv2, audioFiles);
    ok('零匹配时 ok:false', r2.ok === false, JSON.stringify({ ok: r2.ok, n: Object.keys(r2.anchors).length }));
    ok('零匹配时理由说人话', /没有一段能对上/.test(r2.reason || ''), String(r2.reason));
}

console.log('\n=== 阶段1: ' + pass + '/' + (pass + fail) + (fail ? ' === FAIL ===' : ' === ALL PASS ==='));
if (fail) { console.log('失败项：'); fails.forEach(f => console.log('  - ' + f)); }
process.exit(fail ? 1 : 0);

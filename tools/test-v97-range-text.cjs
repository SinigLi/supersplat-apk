/* v97 探针：区间级文本/语言 + merge/split 共存（数据层） */
global.window = global;
require('F:/openclawhome/openclaw/development/projects/supersplat-apk/www/av-audio-store.js');
require('F:/openclawhome/openclaw/development/projects/supersplat-apk/www/av-store.js');
const AS = global.__avAudioStore;
const L = global.__avLogic;

let pass = 0, fail = 0;
const ok = (n, c, extra) => {
    if (c) { pass++; console.log('PASS ' + n + (extra ? ' | ' + String(extra).slice(0, 150) : '')); }
    else { fail++; console.log('FAIL ' + n + (extra ? ' | ' + String(extra).slice(0, 200) : '')); }
};

const meta = { name: 'p', mode: 'audio', folderName: 'v', segAnchors: { 'auto-1': { start_seconds: 0, duration: 6 }, 'auto-2': { start_seconds: 6, duration: 4 } } };
const files = [
    { label: 'auto-1', name: 'seg001_vocals.wav', seq: null },
    { label: 'auto-2', name: 'seg002_vocals.wav', seq: null }
];

/* ---- 1. 区间级文本字段：两区间各自独立 ---- */
const marks = { version: 1, marks: [] };
AS.setRangeChar(marks, 'auto-1', 0, { cardId: 'c1', name: '阿明', global_desc: 'g', prompt_extend: 'p', text_new: '区0台词', text_src_edited: '原0改', target_lang: '四川话' }, { start_seconds: 0, duration: 6 });
AS.setRangeChar(marks, 'auto-1', 3, { cardId: 'c2', name: '小红', global_desc: 'g2', prompt_extend: 'p2', text_new: '区3台词', target_lang: '粤语' }, { start_seconds: 0, duration: 6 });

const list = AS.segRangeList(marks, 'auto-1', 6);
ok('两区间', list.length === 2, JSON.stringify(list));
const r0 = list.find(r => r.at === 0), r3 = list.find(r => r.at === 3);
ok('区间0 text_new 独立', r0 && r0.text_new === '区0台词');
ok('区间0 text_src 独立', r0 && r0.text_src_edited === '原0改');
ok('区间0 target_lang', r0 && r0.target_lang === '四川话');
ok('区间3 text_new 独立', r3 && r3.text_new === '区3台词');
ok('区间3 无 text_src', r3 && r3.text_src_edited === undefined);
ok('区间3 target_lang 独立', r3 && r3.target_lang === '粤语');

/* 重打标不丢文本字段（同区间换角色） */
AS.setRangeChar(marks, 'auto-1', 0, { cardId: 'c3', name: '大壮', global_desc: '', prompt_extend: '' }, { start_seconds: 0, duration: 6 });
const list2 = AS.segRangeList(marks, 'auto-1', 6);
const r0b = list2.find(r => r.at === 0);
ok('换角色后 text_new 保留', r0b && r0b.name === '大壮' && r0b.text_new === '区0台词', JSON.stringify(r0b));
ok('换角色后 target_lang 保留', r0b && r0b.target_lang === '四川话');

/* 清除 target_lang：传 null */
AS.setRangeChar(marks, 'auto-1', 0, { cardId: 'c3', name: '大壮', global_desc: '', prompt_extend: '', target_lang: null }, { start_seconds: 0, duration: 6 });
const r0c = AS.segRangeList(marks, 'auto-1', 6).find(r => r.at === 0);
ok('target_lang=null 可清除', r0c && r0c.target_lang === undefined, JSON.stringify(r0c));

/* ---- 2. merge_prev + split 共存：头部区间导出剔除 ---- */
marks.marks.push({ id: 'm1', type: 'merge_prev', seg: 'auto-1', note: '' });
const out = L.buildExport(meta, marks, files);
const n1 = out.marks.find(x => x.target === 'seg001_vocals');
ok('merge 段仍有 chars（非头部区间）', n1 && n1.chars && n1.chars.length === 1, JSON.stringify(n1 && n1.chars));
ok('头部区间没导出', n1 && !n1.chars.some(c => c.name === '大壮'), JSON.stringify(n1 && n1.chars));
ok('非头部区间带 at_seconds', n1 && n1.chars.some(c => c.name === '小红' && c.at_seconds === 3), JSON.stringify(n1 && n1.chars));
ok('区间文本进 chars 条目', n1 && n1.chars.some(c => c.name === '小红' && c.text_new === '区3台词' && c.target_lang === '粤语'), JSON.stringify(n1 && n1.chars));
ok('merge_prev 标记仍在节点', n1 && n1.merge_prev === true);

/* 无 merge 且无标记的段：导出节点不存在（marks 只含有标记的段，既有口径） */
const n2 = out.marks.find(x => x.target === 'seg002_vocals');
ok('无标记段不产出节点（既有口径）', n2 === undefined, JSON.stringify(n2 || null));

/* ---- 3. 老数据（段级 text_new）兼容兜底 ---- */
const marks3 = { version: 1, marks: [] };
const e3 = AS.upsertSegCharRef(marks3, 'auto-1', [], { start_seconds: 0, duration: 6 });
e3.text_new = '段级旧台词';
e3.regen = true;
const out3 = L.buildExport(meta, marks3, files);
const n3 = out3.marks.find(x => x.target === 'seg001_vocals');
ok('老段级 text_new 仍导出', n3 && n3.text_new === '段级旧台词', JSON.stringify(n3 && Object.keys(n3)));
ok('老段级 regen 仍导出', n3 && n3.regen === true);

/* 区间有文本时，段级不再双写 */
const marks4 = { version: 1, marks: [] };
const e4 = AS.upsertSegCharRef(marks4, 'auto-1', [], { start_seconds: 0, duration: 6 });
e4.text_new = '段级旧台词';
e4.ranges = [{ at: 0, cardId: 'c1', name: '阿明', global_desc: '', prompt_extend: '', text_new: '区间新台词' }];
const out4 = L.buildExport(meta, marks4, files);
const n4 = out4.marks.find(x => x.target === 'seg001_vocals');
ok('区间有文本时段级字段不双写', n4 && n4.text_new === undefined, JSON.stringify(n4 && Object.keys(n4)));
ok('区间文本在 chars 条目', n4 && n4.chars && n4.chars[0].text_new === '区间新台词');

/* ---- 4. regen：区间文本触发的段级 regen 仍工作 ---- */
const marks5 = { version: 1, marks: [] };
const e5 = AS.upsertSegCharRef(marks5, 'auto-1', [], { start_seconds: 0, duration: 6 });
e5.ranges = [{ at: 3, target_lang: '日语' }];
e5.regen = true;
const out5 = L.buildExport(meta, marks5, files);
const n5 = out5.marks.find(x => x.target === 'seg001_vocals');
ok('区间语言条目导出', n5 && n5.chars && n5.chars.some(c => c.target_lang === '日语' && c.at_seconds === 3), JSON.stringify(n5 && n5.chars));

console.log('\n=== v97 data: ' + pass + ' passed, ' + fail + ' failed ===');
process.exit(fail ? 1 : 0);

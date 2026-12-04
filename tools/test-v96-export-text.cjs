/* v96 探针：导出补链 + 中文台词 + 目标语言（数据层，global.window = global 环境） */
global.window = global;
require('F:/openclawhome/openclaw/development/projects/supersplat-apk/www/av-audio-store.js');
require('F:/openclawhome/openclaw/development/projects/supersplat-apk/www/av-store.js');
const AS = global.__avAudioStore;
const L = global.__avLogic;

let pass = 0, fail = 0;
const ok = (n, c, extra) => {
    if (c) { pass++; console.log('PASS ' + n + (extra ? ' | ' + extra : '')); }
    else { fail++; console.log('FAIL ' + n + (extra ? ' | ' + extra : '')); }
};

/* ---- 1. 中文台词列检测 ---- */
const files = [
    { label: 'auto-1', name: 'seg001_vocals.wav', seq: null },
    { label: 'auto-2', name: 'seg002_vocals.wav', seq: null }
];
const csv = [
    '段号,起点秒,时长秒,人声片段,说话人,台词,中文台词',
    '001,0.000,4.000,audio/vocals/seg001_vocals.wav,spk1,hello world,你好世界',
    '002,4.000,4.000,audio/vocals/seg002_vocals.wav,spk1,good morning,早上好'
].join('\n');
const r = AS.anchorsFromCsv(csv, files);
ok('解析成功', r.ok === true, JSON.stringify(r).slice(0, 120));
ok('中文列进 text_zh', r.anchors['auto-1'] && r.anchors['auto-1'].text_zh === '你好世界', JSON.stringify(r.anchors['auto-1']));
ok('原文仍在 text', r.anchors['auto-2'] && r.anchors['auto-2'].text === 'good morning');

/* 无中文列 → text_zh 空串（不炸） */
const csv2 = '段号,起点秒,时长秒,人声片段,说话人,台词\n001,0.000,4.000,audio/vocals/seg001_vocals.wav,spk1,hey';
const r2 = AS.anchorsFromCsv(csv2, files);
ok('无中文列不炸', r2.ok === true && r2.anchors['auto-1'].text_zh === '');

/* ---- 2. 导出透传 text_new / regen / text_src ---- */
const meta = { name: 'p1', mode: 'audio', folderName: 'vocals', segAnchors: r.anchors };
const marks = { version: 1, marks: [] };
AS.setRangeChar(marks, 'auto-1', 0, { cardId: 'c1', name: '阿明', global_desc: 'g', prompt_extend: 'p' }, { start_seconds: 0, duration: 4 });
const m1 = AS.segCharRef(marks, 'auto-1');
m1.text_new = '你好（改）';
m1.regen = true;
m1.text_src_edited = 'hello world（修正）';
const out = L.buildExport(meta, marks, files);
const n1 = out.marks.find(x => x.target === 'seg001_vocals');
ok('text_new 透传', n1 && n1.text_new === '你好（改）', JSON.stringify(n1 && n1.text_new));
ok('regen 透传', n1 && n1.regen === true);
ok('text_src_edited → text_src', n1 && n1.text_src === 'hello world（修正）');
ok('chars 仍在', n1 && n1.chars && n1.chars.length === 1 && n1.chars[0].name === '阿明');
ok('无 char 字段污染', n1 && n1.text_src_edited === undefined);

/* 未编辑原台词 → 不写 text_src */
const marksB = { version: 1, marks: [] };
AS.setRangeChar(marksB, 'auto-2', 0, { cardId: 'c2', name: '小红', global_desc: '', prompt_extend: '' }, { start_seconds: 4, duration: 4 });
const outB = L.buildExport(meta, marksB, files);
const nB = outB.marks.find(x => x.target === 'seg002_vocals');
ok('没改原台词就不带 text_src', nB && nB.text_src === undefined, JSON.stringify(nB && Object.keys(nB)));

/* ---- 3. target_language 顶层字段 ---- */
const outC = L.buildExport(Object.assign({}, meta, { target_lang: '四川话' }), marks, files);
ok('target_language 导出', outC.target_language === '四川话', JSON.stringify(outC.target_language));
const outD = L.buildExport(meta, marks, files);
ok('未设置就不写字段', outD.target_language === undefined);

/* ---- 4. remap 兼容：带新字段的导出能被 collect_units 吃下 ---- */
const remapSrc = require('fs').readFileSync('F:/openclawhome/openclaw/shared_tools/aigc_replace_skill/tools/audio_marks_remap.py', 'utf8');
ok('remap TEXT_KEYS 含 text_src', remapSrc.includes('"text_src"'));
ok('remap TEXT_KEYS 含 regen', remapSrc.includes('"regen"'));

console.log('\n=== v96 data: ' + pass + ' passed, ' + fail + ' failed ===');
process.exit(fail ? 1 : 0);

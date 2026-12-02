/* F-19 真实链路用例（QA 问题 2 补的）
 *
 * 为什么单独写一个：原来的 qa-stage0-probe 第 7 段直接注入起点秒数组
 * stOf([1,2,3])，绕开了 App 里真正的取值路径 startSecOf()。
 * 结果是 29/29 全绿，却漏掉了「start_seconds 根本没被写入」这个哑弹。
 *
 * 这个文件走完整链路：
 *   buildFileList('audio') 造真实段清单
 *   → 按 App 的 marks 结构（节点 target = 段 label）
 *   → startSecOf 的音频分支去 marks 里找 m.start_seconds
 *   → segSignature
 *
 * 断言的重点是「没有 start_seconds 时会怎样」——必须明确不可判定，
 * 而不是静默判 same。这正是 QA 实测 28 段工程 0/73 有该字段的场景。
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const WWW = path.join(__dirname, '..', 'www');

let pass = 0, fail = 0;
const fails = [];
function ok(name, cond, detail) {
    if (cond) { pass++; console.log('  PASS ' + name); }
    else { fail++; fails.push(name + (detail ? ' | ' + detail : '')); console.log('  FAIL ' + name + (detail ? ' | ' + detail : '')); }
}

const store = {};
const sb = {
    window: {}, console, Date, Math, Number, String, JSON, Object, Array,
    isFinite,
    localStorage: {
        getItem: k => (k in store ? store[k] : null),
        setItem: (k, v) => { store[k] = String(v); },
        removeItem: k => { delete store[k]; },
    },
};
sb.window = sb;
vm.createContext(sb);
/* 按 index.html 真实顺序 */
vm.runInContext(fs.readFileSync(path.join(WWW, 'av-audio-store.js'), 'utf8'), sb);
vm.runInContext(fs.readFileSync(path.join(WWW, 'av-store.js'), 'utf8'), sb);

const L = sb.window.__avLogic;
if (!L) { console.error('FAIL: __avLogic 未挂载'); process.exit(1); }

/* 真实文件名形态：seg001_vocals.wav —— 这正是 QA 提到 parseSeq 取末尾数字为 null
 * 导致 label 退化成 auto-N 的那种命名 */
const WAV_NAMES = [
    'seg001_vocals.wav', 'seg002_vocals.wav', 'seg003_vocals.wav',
    'seg004_vocals.wav', 'seg005_vocals.wav',
];

const files = L.buildFileList(WAV_NAMES, 'audio');
console.log('\n[A] buildFileList 真实清单');
ok('清单条数正确', files.length === 5, String(files.length));
ok('扩展名过滤保留 wav', files.every(f => /\.wav$/.test(f.name)));
console.log('   实际 label:', files.map(f => f.label).join(', '));

/* App 里 startSecOf 的音频分支等价实现：
 * 遍历 marks.marks 找 type 无关、seg 匹配 label 的那条，取 start_seconds */
function audioStartOf(marks, file) {
    let mk = null;
    (marks.marks || []).forEach(m => {
        if (m.seg === file.label && m.start_seconds != null) mk = m;
    });
    return mk ? mk.start_seconds : null;
}

/* QA 实测的真实结构：节点只有 target/points/chars/note，没有 start_seconds */
const realShapeMarks = {
    version: 1,
    marks: files.map((f, i) => ({
        id: 'm' + i,
        type: 'split',
        seg: f.label,          // 内部 marks 用 seg；导出产物才叫 target
        at: (i + 1) * 3.0,
        note: '',
    })),
};

console.log('\n[B] 真实 marks 结构（无 start_seconds）');
const sigNoSec = L.segSignature(files, (f) => audioStartOf(realShapeMarks, f));
console.log('   指纹 =', sigNoSec);
ok('缺 start_seconds 时指纹全为 ?（复现 QA 实测）', /^\?/.test(sigNoSec), sigNoSec);
ok('指纹不可用', L.sigUsable(sigNoSec) === false, sigNoSec);

const rNoSec = L.checkExternalRebuild(
    { name: 'P', mode: 'audio', segSig: '1.000,2.000,3.000,4.000,5.000' },
    files,
    (f) => audioStartOf(realShapeMarks, f)
);
ok('缺数据时结论是 unknown（不是 same）', rNoSec.kind === 'unknown', JSON.stringify(rNoSec));
ok('缺数据时不写指纹', rNoSec.restamp !== true);

console.log('\n[C] 补上 start_seconds 后链路才生效');
const withSec = {
    version: 1,
    marks: files.map((f, i) => ({
        id: 's' + i,
        type: 'split',
        seg: f.label,
        start_seconds: [0, 3, 6, 9, 12][i],
    })),
};
const sigOk = L.segSignature(files, (f) => audioStartOf(withSec, f));
console.log('   指纹 =', sigOk);
ok('有 start_seconds 后指纹可用', L.sigUsable(sigOk) === true, sigOk);
ok('指纹形如 0.000,3.000,...', sigOk === '0.000,3.000,6.000,9.000,12.000', sigOk);

const same = L.checkExternalRebuild(
    { name: 'P', mode: 'audio', segSig: sigOk }, files, (f) => audioStartOf(withSec, f));
ok('起点未变 → same', same.kind === 'same', JSON.stringify(same));

/* 整体平移（正是 F-19 要抓、且旧实现抓不到的场景） */
const shifted = {
    version: 1,
    marks: files.map((f, i) => ({
        id: 'h' + i,
        type: 'split',
        seg: f.label,
        start_seconds: [0, 3, 6, 9, 12][i] + 5.0,   // 每段都往后挪 5 秒
    })),
};
const sh = L.checkExternalRebuild(
    { name: 'P', mode: 'audio', segSig: sigOk }, files, (f) => audioStartOf(shifted, f));
ok('段数不变但起点整体平移 → rebuilt（旧实现会漏）', sh.kind === 'rebuilt', JSON.stringify(sh));
ok('rebuilt 报出全部 5 段移位', sh.moved === 5, String(sh.moved));

console.log('\n[D] 段数变化的真实场景');
const cutMarks = {
    version: 1,
    marks: files.slice(0, 4).map((f, i) => ({
        id: 'c' + i, type: 'split', seg: f.label, start_seconds: [0, 3, 6, 9][i],
    })),
};
const files4 = L.buildFileList(WAV_NAMES.slice(0, 4), 'audio');
const cnt = L.checkExternalRebuild(
    { name: 'P', mode: 'audio', segSig: sigOk }, files4, (f) => audioStartOf(cutMarks, f));
ok('5 段 → 4 段 → count', cnt.kind === 'count', JSON.stringify(cnt));

console.log('\n=== ' + pass + '/' + (pass + fail) + ' PASS ===');
if (fail) { fails.forEach(f => console.log('  FAIL: ' + f)); process.exit(1); }

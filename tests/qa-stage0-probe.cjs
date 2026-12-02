/* QA 复跑用：阶段 0.5 + 阶段 0 的对外行为验点
 *
 * 这个文件是给 QA 独立复跑用的，不依赖开发的自测结论。
 * 它不复用 tests/ 下的任何文件，自己造数据、自己断言。
 *
 * 跑法：
 *   cd development/projects/supersplat-apk
 *   node tests/qa-stage0-probe.cjs
 *
 * 退出码 0 = 全过，非 0 = 有失败项。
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

/* 按 index.html 的真实顺序加载三个模块 */
function loadSandbox() {
    const store = {};
    const sb = {
        window: {}, console, Date, Math, Number, String, JSON, Object, Array,
        localStorage: {
            getItem: k => (k in store ? store[k] : null),
            setItem: (k, v) => { store[k] = String(v); },
            removeItem: k => { delete store[k]; },
        },
    };
    sb.window = sb;
    vm.createContext(sb);
    for (const f of ['av-common.js', 'av-audio-store.js', 'av-store.js']) {
        vm.runInContext(fs.readFileSync(path.join(WWW, f), 'utf8'), sb);
    }
    return sb;
}

const sb = loadSandbox();
const CM = sb.window.__avCommon;
const AS = sb.window.__avAudioStore;
const L = sb.window.__avLogic;

console.log('\n[1] 三个全局都挂上了（缺任一 = 白屏）');
ok('window.__avCommon', !!CM);
ok('window.__avAudioStore', !!AS);
ok('window.__avLogic', !!L);

console.log('\n[2] index.html 脚本顺序');
const html = fs.readFileSync(path.join(WWW, 'index.html'), 'utf8');
const order = ['av-common.js', 'av-audio-store.js', 'av-store.js', 'av-ui.js']
    .map(f => html.indexOf(f));
ok('四个脚本都存在', order.every(i => i >= 0), JSON.stringify(order));
ok('顺序 common < audio-store < store < ui',
    order[0] < order[1] && order[1] < order[2] && order[2] < order[3],
    JSON.stringify(order));

console.log('\n[3] av-common 公共件可用');
ok('el 造节点', typeof CM.el === 'function');
ok('fmt2 两位', CM.fmt2(1.234) === '1.23', CM.fmt2(1.234));
ok('fmtSize KB', CM.fmtSize(2048) === '2KB', CM.fmtSize(2048));
ok('dlog 不抛', (() => { try { CM.dlog('t'); return true; } catch (e) { return false; } })());

console.log('\n[4] 音频导出：只有 at_seconds，没有 at_frame');
const ameta = { name: 'QA', mode: 'audio' };
const amarks = {
    version: 1, marks: [
        { type: 'split', seg: 'seg1', at: 1.234 },
        { type: 'char_ref', seg: 'seg1', at: 1.0, chars: [{ name: '甲', global_desc: 'x', prompt_extend: 'y' }] },
    ],
};
const afiles = [{ label: 'seg1', name: 'seg1_vocals.wav' }];
const aout = L.buildExport(ameta, amarks, afiles);
const aj = JSON.stringify(aout);
ok('导出成功', !!aout);
ok('含 at_seconds', aj.includes('at_seconds'), aj.slice(0, 200));
ok('**不含 at_frame**', !aj.includes('at_frame'), aj.slice(0, 300));
ok('不含 at_frame 也不含 fps 语义残留',
    !aj.includes('"fps"'), aj.slice(0, 300));
ok('音频 char 挂到 target.chars',
    Array.isArray(aout.marks[0].chars) && aout.marks[0].chars.length === 1,
    JSON.stringify(aout.marks[0]));

console.log('\n[5] 视频导出：仍写 at_frame（不能被音频改动污染）');
const vmeta = { name: 'QA', mode: 'video', fps: 25 };
const vmarks = {
    version: 1, marks: [
        { type: 'split', seg: 'seg1', at: 1.0 },
        { type: 'char_ref', seg: 'seg1', at: 0.2, chars: [{ name: '乙', global_desc: '', prompt_extend: '' }] },
    ],
};
const vfiles = [{ label: 'seg1', name: 'shot001.mp4' }];
const vout = L.buildExport(vmeta, vmarks, vfiles);
const vj = JSON.stringify(vout);
ok('视频含 at_frame', vj.includes('at_frame'), vj.slice(0, 300));
ok('视频 at_frame=25 (1.0s@25fps)', vj.includes('25'), vj.slice(0, 300));
ok('视频带 fps', vj.includes('"fps":25'), vj.slice(0, 400));

console.log('\n[6] 量化分发');
ok('音频 0.05 网格', Math.abs(L.quantize(1.234, 'audio', 25, 0.05) - 1.25) < 1e-9);
ok('视频帧网格', Math.abs(L.quantize(1.234, 'video', 25, 0.05) - 31 / 25) < 1e-9);

console.log('\n[7] F-19 外部重建检测');
const mkFiles = n => Array.from({ length: n }, (_, i) => ({ label: 'seg' + (i + 1), name: 'f' + i }));
const stOf = arr => (f, i) => arr[i];

ok('无 segSig → first（不报警）',
    L.checkExternalRebuild({ name: 'P', mode: 'audio' }, mkFiles(3), stOf([1, 2, 3])).kind === 'first');
ok('一致 → same',
    L.checkExternalRebuild({ segSig: '1.000,2.000,3.000' }, mkFiles(3), stOf([1, 2, 3])).kind === 'same');
ok('段数变化 → count',
    L.checkExternalRebuild({ segSig: '1.000,2.000,3.000' }, mkFiles(4), stOf([1, 2, 3, 4])).kind === 'count');
ok('起点移位超容差 → rebuilt',
    L.checkExternalRebuild({ segSig: '1.000,2.000,3.000' }, mkFiles(3), stOf([1, 2, 3.5])).kind === 'rebuilt');
ok('移位在容差内 → same（不误报）',
    L.checkExternalRebuild({ segSig: '1.000,2.000,3.000' }, mkFiles(3), stOf([1, 2, 3.015])).kind === 'same');
ok('容差 = 0.02（与 PC 脚本一致）', L.SEG_TOL === 0.02, String(L.SEG_TOL));

/* 真实场景：seg003 内切一刀 */
const sig3 = L.segSignature(mkFiles(3), stOf([43.617, 46.733, 47.533]));
const cut = L.checkExternalRebuild({ segSig: sig3 }, mkFiles(4), stOf([43.617, 45.0, 46.733, 47.533]));
ok('切一刀 → count', cut.kind === 'count', JSON.stringify(cut));
ok('提示文案含「错位」', /错位/.test(cut.msg), cut.msg);

console.log('\n[8] 指纹写回不自激');
const m = { name: 'P', mode: 'audio' };
L.stampSegSig(m, mkFiles(3), stOf([1, 2, 3]));
ok('写回后有 segSig', !!m.segSig, m.segSig);
ok('写回后再比 → same',
    L.checkExternalRebuild(m, mkFiles(3), stOf([1, 2, 3])).kind === 'same');

console.log('\n=== ' + pass + '/' + (pass + fail) + ' PASS ===');
if (fail) {
    console.log('失败项：');
    fails.forEach(f => console.log('  - ' + f));
    process.exit(1);
}

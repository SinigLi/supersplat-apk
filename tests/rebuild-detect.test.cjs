/* F-19 外部重建检测（阶段 0.5）单测
 *
 * 只测 av-store.js 里的纯逻辑（segSignature / sigEqual / checkExternalRebuild），
 * 不碰 DOM、不碰真机。
 *
 * 背景：PC 侧 audio_man 重切后 切分清单.csv 变了，App 里标记还挂旧段号。
 * 这里验的是「能不能发现并说清楚」，不是「能不能自动修」。
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const WWW = path.join(__dirname, '..', 'www');
const src = fs.readFileSync(path.join(WWW, 'av-store.js'), 'utf8');
/* av-store.js 现在会引用 av-audio-store.js 挂的 __avAudioStore（音频扩展名
 * 只保留一处权威），所以测试必须按 index.html 的真实顺序先加载它。
 * 之前这里只加载 av-store.js，属于测试装配与生产不一致。 */
const audioStoreSrc = fs.readFileSync(path.join(WWW, 'av-audio-store.js'), 'utf8');

// 最小 DOM/存储桩：av-store.js 只用到 localStorage
const store = {};
const sandbox = {
    window: {},
    localStorage: {
        getItem: (k) => (k in store ? store[k] : null),
        setItem: (k, v) => { store[k] = String(v); },
        removeItem: (k) => { delete store[k]; }
    },
    console,
    Date
};
sandbox.window = sandbox;
vm.createContext(sandbox);
vm.runInContext(audioStoreSrc, sandbox);   // 依赖先于使用者，与 index.html 一致
vm.runInContext(src, sandbox);

const L = sandbox.window.__avLogic;
if (!L) {
    console.error('FAIL: __avLogic 未挂载');
    process.exit(1);
}

let pass = 0, fail = 0;
const failures = [];
function check(name, cond, detail) {
    if (cond) { pass++; console.log('  PASS ' + name); }
    else {
        fail++;
        failures.push(name + (detail ? '  | ' + detail : ''));
        console.log('  FAIL ' + name + (detail ? '  | ' + detail : ''));
    }
}

const files = (n) => Array.from({ length: n }, (_, i) => ({ label: 'seg' + (i + 1), name: 'f' + i }));
const startsFrom = (arr) => (f, i) => arr[i];

console.log('\n[A] segSignature 基本行为');
check('段数正确拼接', L.segSignature(files(3), startsFrom([1.5, 2.25, 10])) === '1.500,2.250,10.000',
      L.segSignature(files(3), startsFrom([1.5, 2.25, 10])));
check('空清单给空串', L.segSignature([], startsFrom([])) === '');
check('null 起点记 ?', L.segSignature(files(2), startsFrom([null, 3])) === '?,3.000',
      L.segSignature(files(2), startsFrom([null, 3])));

console.log('\n[B] sigEqual 容差');
check('完全相同 → true', L.sigEqual('1.000,2.000', '1.000,2.000'));
check('差异 0.01 (< 0.02) → true', L.sigEqual('1.000,2.000', '1.010,2.000'));
check('差异 0.03 (> 0.02) → false', L.sigEqual('1.000,2.000', '1.030,2.000') === false);
check('段数不同 → false', L.sigEqual('1,2', '1,2,3') === false);
check('空值 → false', L.sigEqual('', '1') === false);
check('null → false', L.sigEqual(null, '1') === false);
/* QA 2026-12-02：旧断言是「? 占位跳过比对 → true」。那正是哑弹本身——
 * 指纹拿不全时静默放行，「段数不变、起点整体平移」永远判 same。
 * 现在 ? 表示不可判定，必须返回 false，由调用方给出 unknown。 */
check('? 占位不可判定（不再静默放行）', L.sigEqual('?,2.000', '99.000,2.000') === false);
check('NaN 脏指纹不可判定', L.sigEqual('NaN,2.000', 'NaN,2.000') === false);
check('非数字脏指纹不可判定', L.sigEqual('abc,def', 'abc,def') === false);
check('恰好等于容差算命中（与 PC 侧一致）',
      L.sigEqual('3.000', '3.020') === true, '3.000 vs 3.020');
check('超过容差 → false', L.sigEqual('3.000', '3.021') === false);
check('容差可覆盖', L.sigEqual('1.000', '1.050', 0.1) === true);
check('sigUsable 接受纯数字', L.sigUsable('1.000,2.000') === true);
check('sigUsable 拒绝含 ?', L.sigUsable('1.000,?') === false);

console.log('\n[C] checkExternalRebuild 四种结论');
const mk = (sig) => ({ name: 'P', mode: 'audio', segSig: sig });
/* QA 问题 1：拿不到起点秒时必须给 unknown，不能静默 same，也不能当 first 写脏指纹 */
const unknownRes = L.checkExternalRebuild(mk('1.000,2.000,3.000'), files(3), startsFrom([null, null, null]));
check('起点秒全缺 → unknown（不静默）', unknownRes.kind === 'unknown', JSON.stringify(unknownRes));
check('unknown 时 ok=false', unknownRes.ok === false);
check('unknown 不触发写指纹', unknownRes.restamp !== true);

/* 首加载但拿不到数据：不能报 first（否则会存一堆 ?） */
const firstNoData = L.checkExternalRebuild(null, files(3), startsFrom([null, null, null]));
check('无数据时不报 first（不写脏指纹）', firstNoData.kind === 'unknown', JSON.stringify(firstNoData));

let r = L.checkExternalRebuild(null, files(3), startsFrom([1, 2, 3]));
check('无 meta → first', r.ok === true && r.kind === 'first', JSON.stringify(r));

r = L.checkExternalRebuild({ name: 'P', mode: 'audio' }, files(3), startsFrom([1, 2, 3]));
check('无 segSig → first（首次加载不报警）', r.ok === true && r.kind === 'first', JSON.stringify(r));

r = L.checkExternalRebuild(mk('1.000,2.000,3.000'), files(3), startsFrom([1, 2, 3]));
check('指纹一致 → same', r.ok === true && r.kind === 'same', JSON.stringify(r));

r = L.checkExternalRebuild(mk('1.000,2.000,3.000'), files(4), startsFrom([1, 2, 3, 4]));
check('段数变化 → count', r.ok === false && r.kind === 'count', JSON.stringify(r));
check('count 报告里带旧新段数', /3/.test(r.msg) && /4/.test(r.msg), r.msg);

r = L.checkExternalRebuild(mk('1.000,2.000,3.000'), files(3), startsFrom([1, 2, 3.5]));
check('段数同但起点移位 → rebuilt', r.ok === false && r.kind === 'rebuilt', JSON.stringify(r));
check('rebuilt 报出移位段数', r.moved === 1, 'moved=' + r.moved);

r = L.checkExternalRebuild(mk('1.000,2.000,3.000'), files(3), startsFrom([1, 2, 3.015]));
check('移位在容差内 → same（不误报）', r.ok === true && r.kind === 'same', JSON.stringify(r));

console.log('\n[D] 真实场景：切一刀后整体后移');
/* 真实数据：seg003 内切一刀，之后所有段起点右移。
 * 旧: 43.617 / 46.733 / 47.533
 * 新: 43.617 / 45.000 / 46.733 / 47.533  (在 45.0 处切开 → 多一段) */
const oldSig = L.segSignature(files(3), startsFrom([43.617, 46.733, 47.533]));
const newFiles = files(4);
r = L.checkExternalRebuild(mk(oldSig), newFiles, startsFrom([43.617, 45.0, 46.733, 47.533]));
check('切一刀 → count 不一致', r.ok === false && r.kind === 'count', JSON.stringify(r));
check('提示含「可能错位」', /错位/.test(r.msg), r.msg);

console.log('\n[E] stampSegSig 写回');
const meta = { name: 'P', mode: 'audio' };
L.stampSegSig(meta, files(3), startsFrom([1, 2, 3]));
check('写入 segSig', meta.segSig === '1.000,2.000,3.000', meta.segSig);
check('写入时间戳', typeof meta.segSigAt === 'string' && meta.segSigAt.length > 10);
r = L.checkExternalRebuild(meta, files(3), startsFrom([1, 2, 3]));
check('写回后再比 → same（不自激）', r.ok === true && r.kind === 'same', JSON.stringify(r));

console.log('\n[F] 容差与 PC 侧脚本一致');
check('SEG_TOL 导出为 0.02', L.SEG_TOL === 0.02, String(L.SEG_TOL));

console.log('\n=== ' + pass + '/' + (pass + fail) + ' PASS ===');
if (fail) {
    failures.forEach(f => console.log('  FAIL: ' + f));
    process.exit(1);
}

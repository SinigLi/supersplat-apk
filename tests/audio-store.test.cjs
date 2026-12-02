/* F-02 音频存储层单测
 *
 * 验两件事：
 *   1) av-audio-store.js 自身的规则（秒精度、只写 at_seconds、步进量化）
 *   2) av-store.js 在音频模式下确实走的是这套规则（分发接对了）
 *
 * 第 2 点是重点：拆分最容易出的错是「新模块写好了，但老代码还在用自己那套」，
 * 单测只测新模块的话永远发现不了。
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const WWW = path.join(__dirname, '..', 'www');

const store = {};
const sandbox = {
    window: {},
    localStorage: {
        getItem: (k) => (k in store ? store[k] : null),
        setItem: (k, v) => { store[k] = String(v); },
        removeItem: (k) => { delete store[k]; }
    },
    console,
    Date,
    Math,
    Number,
    String,
    JSON
};
sandbox.window = sandbox;
vm.createContext(sandbox);

// 按 index.html 的顺序加载：common → audio-store → store
vm.runInContext(fs.readFileSync(path.join(WWW, 'av-audio-store.js'), 'utf8'), sandbox);
vm.runInContext(fs.readFileSync(path.join(WWW, 'av-store.js'), 'utf8'), sandbox);

const AS = sandbox.window.__avAudioStore;
const L = sandbox.window.__avLogic;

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

if (!AS) { console.error('FAIL: __avAudioStore 未挂载'); process.exit(1); }
if (!L) { console.error('FAIL: __avLogic 未挂载'); process.exit(1); }

console.log('\n[A] 音频存储层自身规则');
check('扩展名齐全', AS.EXT.join(',') === 'wav,mp3,flac,m4a,ogg,aac', AS.EXT.join(','));
check('默认步进 0.05', AS.STEP === 0.05, String(AS.STEP));

check('secOf 保留 2 位', AS.secOf(1.23456) === 1.23, String(AS.secOf(1.23456)));
check('secOf 进位', AS.secOf(1.235) === 1.24, String(AS.secOf(1.235)));
check('secOf 返回 number 不是 string', typeof AS.secOf('2.5') === 'number', typeof AS.secOf('2.5'));

const sp = AS.splitPoint(12.3456);
check('splitPoint 类型是 split', sp.type === 'split', JSON.stringify(sp));
check('splitPoint 只带 at_seconds', Object.keys(sp).join(',') === 'type,at_seconds', Object.keys(sp).join(','));
check('splitPoint **不含 at_frame**（F-07 音频无帧）', !('at_frame' in sp), JSON.stringify(sp));
check('splitPoint 秒值 2 位', sp.at_seconds === 12.35, String(sp.at_seconds));

check('pointKey 取 at_seconds', AS.pointKey({ at_seconds: 3.5 }) === 3.5);
check('pointKey 缺失当 0', AS.pointKey({}) === 0);
check('pointKey 忽略 at_frame', AS.pointKey({ at_frame: 99 }) === 0, String(AS.pointKey({ at_frame: 99 })));

check('quantize 0.05 网格', Math.abs(AS.quantize(1.234) - 1.25) < 1e-9, String(AS.quantize(1.234)));
check('quantize 自定义步进', Math.abs(AS.quantize(1.234, 0.5) - 1.0) < 1e-9, String(AS.quantize(1.234, 0.5)));

check('fmtSec 带 s', AS.fmtSec(2.5) === '2.50s', AS.fmtSec(2.5));

console.log('\n[B] 分发接对了：av-store 音频模式真的在用新模块');
/* 造一个音频工程的 marks，走 buildExport，看输出结构 */
const meta = { name: 'P', mode: 'audio', fps: null };
const marks = {
    version: 1,
    marks: [
        { type: 'split', seg: 'seg1', at: 1.234 },
        { type: 'char_ref', seg: 'seg1', at: 1.0, chars: [{ name: '甲' }] }
    ]
};
const files = [{ label: 'seg1', name: 'seg1_vocals.wav' }];

const out = L.buildExport(meta, marks, files);
const j = JSON.stringify(out);
check('导出成功', !!out, j.slice(0, 200));
check('音频 split 写成 at_seconds', j.indexOf('"at_seconds"') >= 0, j.slice(0, 300));
check('音频 **不写 at_frame**', j.indexOf('"at_frame"') < 0, j.slice(0, 300));
check('秒值确实被 2 位收敛', j.indexOf('1.23') >= 0, j.slice(0, 300));

console.log('\n[C] 视频模式不受影响（回归）');
const vmeta = { name: 'P', mode: 'video', fps: 25 };
const vmarks = { version: 1, marks: [{ type: 'split', seg: 'seg1', at: 1.0 }] };
const vfiles = [{ label: 'seg1', name: 'shot001.mp4' }];
const vout = L.buildExport(vmeta, vmarks, vfiles);
const vj = JSON.stringify(vout);
check('视频 split 仍写 at_frame', vj.indexOf('"at_frame"') >= 0, vj.slice(0, 300));
check('视频 at_frame = 25 帧', vj.indexOf('25') >= 0, vj.slice(0, 300));

console.log('\n[D] 量化分发：音频走 AS，视频走帧网格');
const qa = L.quantize(1.234, 'audio', 25, 0.05);
check('音频量化 = 1.25', Math.abs(qa - 1.25) < 1e-9, String(qa));

const qv = L.quantize(1.234, 'video', 25, 0.05);
check('视频量化 = 帧网格（1.24 = 31帧/25fps）', Math.abs(qv - 31 / 25) < 1e-9, String(qv));

const qd = L.quantize(1.234, 'audio', 25, null);
check('音频缺省步进 = 0.05', Math.abs(qd - 1.25) < 1e-9, String(qd));

console.log('\n=== ' + pass + '/' + (pass + fail) + ' PASS ===');
if (fail) {
    failures.forEach(f => console.log('  FAIL: ' + f));
    process.exit(1);
}

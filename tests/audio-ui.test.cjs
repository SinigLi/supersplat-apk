/* F-01 音频播放引擎单测
 *
 * 这个模块能被单测，本身就是解耦的证明：它不认识 DOM、不认识 S，
 * 只认识注入进来的 getViz 和几个渲染回调。所以下面不用任何浏览器环境。
 *
 * 用一个假的 AudioContext 替身来跑，验的是引擎自己的时间账本和状态机——
 * 移动端 WebAudio 最常出问题的地方就是 offset/startedAt 算错，
 * 一次 seek 之后位置回跳或者不回跳。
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

/* ---- 假 AudioContext：时间由我们手动推 ---- */
let clock = 0;
const started = [];
function FakeCtx() {
    this.state = 'running';
    /* currentTime 必须跟着外部 clock 走，否则测不出时间账本 */
    Object.defineProperty(this, 'currentTime', { get: () => clock, configurable: true });
    this.destination = { connect() { } };
}
FakeCtx.prototype.resume = function () { this.state = 'running'; };
FakeCtx.prototype.createBuffer = function (ch, len, sr) {
    return { duration: len / sr, mono: null, copyToChannel() { } };
};
FakeCtx.prototype.createBufferSource = function () {
    const self = this;
    const src = {
        buffer: null, onended: null,
        connect() { },
        disconnect() { },
        start(when, offset) { started.push({ offset: offset, at: clock }); src._offset = offset; src._startAt = clock; },
        stop() { if (src.onended) src.onended(); },
    };
    return src;
};

const sb = {
    window: {}, console, Math, Number, String, Object, Array, JSON,
    setInterval: () => 0,
    clearInterval: () => { },
};
sb.window = sb;
sb.window.AudioContext = FakeCtx;
vm.createContext(sb);
vm.runInContext(fs.readFileSync(path.join(WWW, 'av-audio-ui.js'), 'utf8'), sb);

const AU = sb.window.__avAudioUi;
if (!AU) { console.error('FAIL: __avAudioUi 未挂载'); process.exit(1); }

/* 注入假依赖 */
let viz = {
    a: { mono: new Float32Array(100), sr: 100, dur: 1.0 },
    b: { mono: new Float32Array(300), sr: 100, dur: 3.0 },
};
let posCalls = 0, btnCalls = 0, headCalls = 0;
AU.configure({
    getViz: n => viz[n] || null,
    onPos: () => posCalls++,
    onPlayBtn: () => btnCalls++,
    onVizHead: () => headCalls++,
    log: () => { }
});

console.log('\n[A] 装载');
ok('未装载时 hasBuffer=false', AU.hasBuffer() === false);
ok('装载不存在的段 → false', AU.load('zzz') === false);
ok('装载 a → true', AU.load('a') === true);
ok('装载后 hasBuffer=true', AU.hasBuffer() === true);
ok('currentName=a', AU.currentName() === 'a');
ok('时长取自 buffer（1.0s @100sr*100）', AU.duration(null) === 1.0, String(AU.duration(null)));
ok('重装同一段 → 幂等 true', AU.load('a') === true);
ok('切到 b 会换 buffer', AU.load('b') === true && AU.currentName() === 'b');
ok('b 时长 3.0s', AU.duration(null) === 3.0, String(AU.duration(null)));

console.log('\n[B] 播放 / 暂停 / 时间账本');
AU.load('b');
ok('初始 time=0', AU.time() === 0, String(AU.time()));
ok('play 成功', AU.play() === true);
ok('isPlaying=true', AU.isPlaying() === true);
ok('重复 play 幂等', AU.play() === true);

// 推进时钟 1.5s
clock = 1.5;
ok('播放 1.5s 后 time=1.5', Math.abs(AU.time() - 1.5) < 1e-9, String(AU.time()));

AU.pause();
ok('暂停后 isPlaying=false', AU.isPlaying() === false);
ok('暂停保持位置 1.5', Math.abs(AU.time() - 1.5) < 1e-9, String(AU.time()));

// 再播：从 1.5 继续
clock = 2.0;
AU.play();
ok('续播的 start offset = 1.5', started[started.length - 1].offset === 1.5,
    JSON.stringify(started[started.length - 1]));
clock = 2.5;
ok('续播 0.5s 后 time=2.0', Math.abs(AU.time() - 2.0) < 1e-9, String(AU.time()));

console.log('\n[C] seek');
AU.seek(0.4);
ok('seek 后 time=0.4', Math.abs(AU.time() - 0.4) < 1e-9, String(AU.time()));
ok('seek 会回调 onPos', posCalls > 0);

AU.seek(-5);
ok('seek 负值夹到 0', AU.time() === 0, String(AU.time()));

/* 钳位要在暂停态验：播放中 seek 到末尾会触发「重播从头」逻辑，
 * 那是另一条刻意行为（见 [D]），不能和钳位混在一起测 */
AU.pause();
AU.seek(99);
ok('暂停态 seek 超界夹到 dur', Math.abs(AU.time() - 3.0) < 1e-9, String(AU.time()));

console.log('\n[D] 播放到末尾后再播 → 从头');
/* 已暂停在 3.0（末尾），此时 play 应从头开始 */
const before = started.length;
AU.play();
ok('末尾 play 会重新 start', started.length > before);
ok('重新 start 的 offset = 0', started[started.length - 1].offset === 0,
    JSON.stringify(started[started.length - 1]));

console.log('\n[E] 卸载与停止');
AU.stop();
ok('stop 后 isPlaying=false', AU.isPlaying() === false);
ok('stop 不丢 buffer', AU.hasBuffer() === true);
AU.unload();
ok('unload 后 hasBuffer=false', AU.hasBuffer() === false);
ok('unload 后 currentName=null', AU.currentName() === null);
ok('unload 后 time=0', AU.time() === 0, String(AU.time()));

console.log('\n[F] 无 AudioContext 环境要安全失败');
const sb2 = { window: {}, console, Math, Number, String, Object, Array, JSON, setInterval: () => 0, clearInterval: () => { } };
sb2.window = sb2;   // 不提供 AudioContext
vm.createContext(sb2);
vm.runInContext(fs.readFileSync(path.join(WWW, 'av-audio-ui.js'), 'utf8'), sb2);
const AU2 = sb2.window.__avAudioUi;
AU2.configure({ getViz: n => (n === 'x' ? { mono: new Float32Array(10), sr: 10, dur: 1 } : null) });
ok('无 AudioContext 时 load 返回 false 不抛', AU2.load('x') === false);
ok('无 AudioContext 时 play 返回 false 不抛', AU2.play() === false);

console.log('\n=== ' + pass + '/' + (pass + fail) + ' PASS ===');
if (fail) {
    fails.forEach(f => console.log('  FAIL: ' + f));
    process.exit(1);
}

/* v76 门禁：确认三个新模块真的进了包，且加载顺序正确
 *
 * 为什么必须验这个：这批改动是「把代码搬到新文件」，如果脚本没被 CI 同步进
 * assets/public，页面会白屏——但构建照样成功、APK 照样能装。语法检查和单测
 * 都在源目录跑，看不到包里到底有没有。
 */
'use strict';

const fs = require('fs');
const zlib = require('zlib');

const APK = process.argv[2];
if (!APK) { console.error('usage: node verify_v76.cjs <apk>'); process.exit(1); }

const raw = fs.readFileSync(APK);
let p = raw.length - 22;
for (; p >= 0 && raw.readUInt32LE(p) !== 0x06054b50; p--);
if (p < 0) { console.error('no end-of-central-directory'); process.exit(1); }

const nEntries = raw.readUInt16LE(p + 10);
const cdOff = raw.readUInt32LE(p + 16);
const entries = {};
let off = cdOff;
for (let i = 0; i < nEntries; i++) {
    const nl = raw.readUInt16LE(off + 28), el = raw.readUInt16LE(off + 30), cl = raw.readUInt16LE(off + 32);
    const name = raw.toString('utf8', off + 46, off + 46 + nl);
    entries[name] = {
        csize: raw.readUInt32LE(off + 20),
        method: raw.readUInt16LE(off + 10),
        lho: raw.readUInt32LE(off + 42),
    };
    off += 46 + nl + el + cl;
}

function readEntry(name) {
    const e = entries[name];
    if (!e) return null;
    const nl = raw.readUInt16LE(e.lho + 26), el = raw.readUInt16LE(e.lho + 28);
    const start = e.lho + 30 + nl + el;
    const data = raw.subarray(start, start + e.csize);
    return e.method === 0 ? data : zlib.inflateRawSync(data);
}

let pass = 0, fail = 0;
const fails = [];
function ok(name, cond, detail) {
    if (cond) { pass++; console.log('  OK   ' + name); }
    else { fail++; fails.push(name); console.log('  FAIL ' + name + (detail ? ' | ' + detail : '')); }
}

console.log('=== v76 门禁：新模块进包 + 加载顺序 ===\n');

/* 1. 三个新模块必须存在，且带着各自的全局挂载标记 */
const mods = [
    ['assets/public/av-common.js', '__avCommon', '公共小工具'],
    ['assets/public/av-audio-store.js', '__avAudioStore', '音频存储规则'],
    ['assets/public/av-audio-ui.js', '__avAudioUi', '音频播放引擎'],
    ['assets/public/av-store.js', '__avLogic', '存储层'],
    ['assets/public/av-ui.js', 'bindAudioEngine', 'UI 层'],
];
for (const [f, mark, label] of mods) {
    const b = readEntry(f);
    const okk = b && b.toString('utf8').includes(mark);
    ok(label + ' (' + f.split('/').pop() + ') 含 ' + mark, okk, b ? '' : '文件不存在');
}

/* 2. 加载顺序：后加载依赖前者挂的全局，顺序错了直接白屏 */
const htmlB = readEntry('assets/public/index.html');
ok('index.html 存在', !!htmlB);
if (htmlB) {
    const h = htmlB.toString('utf8');
    const order = ['av-common.js', 'av-audio-store.js', 'av-store.js', 'av-audio-ui.js', 'av-ui.js'];
    const pos = order.map(s => h.indexOf(s));
    ok('五个脚本标签都在', pos.every(v => v >= 0), JSON.stringify(pos));
    const sorted = pos.every((v, i) => i === 0 || (pos[i - 1] >= 0 && v > pos[i - 1]));
    ok('顺序 common → audio-store → store → audio-ui → ui', sorted, JSON.stringify(pos));
}

/* 3. F-04 修复必须真的进包：音频挂载规则里有 mountChars，且不含 at_frame 写入 */
const asb = readEntry('assets/public/av-audio-store.js');
if (asb) {
    const s = asb.toString('utf8');
    ok('av-audio-store 含 mountChars（F-04 修复）', s.includes('mountChars'));
    ok('av-audio-store 明确不写 at_frame', !/e\.at_frame\s*=/.test(s));
}

/* 4. 反向断言：av-ui.js 里不该再有 AP 状态的直接读写（已搬到 av-audio-ui）
 *    锚点必须是语法形式，不能是裸词——裸词会命中注释里的说明文字，
 *    那种误报会白烧一轮交付。 */
const vuib = readEntry('assets/public/av-ui.js');
if (vuib) {
    const s = vuib.toString('utf8');
    const apAssign = /AP\.(playing|buf|offset|dur)\s*=/.test(s);
    ok('av-ui.js 不再直接写 AP 状态（已搬走）', !apAssign,
        apAssign ? '仍有 AP.xxx = 赋值' : '');
    ok('av-ui.js 仍保留 apTime 转发（视频分支需要）', /function apTime\s*\(/.test(s));
    ok('av-ui.js 有 bindAudioEngine 注入调用', /bindAudioEngine\(\)/.test(s));
}

/* 5. 原生侧不受影响（这批没动 Java，但播放能力和解压插件要在） */
const dexNames = Object.keys(entries).filter(k => /^classes\d*\.dex$/.test(k));
ok('dex 存在于包内', dexNames.length > 0, dexNames.join(','));
let dexHit = false;
for (const d of dexNames) {
    const b = readEntry(d);
    if (b && b.toString('latin1').includes('ExtractPlugin')) { dexHit = true; break; }
}
ok('ExtractPlugin 仍在 dex（解压中心未受影响）', dexHit, '扫了 ' + dexNames.length + ' 个 dex');

console.log('\n=== ' + pass + '/' + (pass + fail) + ' ' + (fail ? 'FAIL' : 'ALL PASS') + ' ===');
if (fail) { console.log('失败项：'); fails.forEach(f => console.log('  - ' + f)); process.exit(1); }

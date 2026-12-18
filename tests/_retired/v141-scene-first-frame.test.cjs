/* [RETIRED 2026-12-18] v141 的 scene_ref 做法被老板否决（打标页内选场景必须「确认才存、取消不存」），
 * 本文件不再作为回归；替代行为见 tests/v142-tag-scene-attr.test.cjs。
 * 唯一仍有效的检查（adjustResize 在 manifest）已迁入 v142 交付校验。 */
/* v141: entering the tag page already resolves a legal target. A normal frame belongs to segment frame 0. */
'use strict';
const fs = require('fs');
const assert = require('assert');
const path = require('path');
global.window = global;
global.localStorage = { getItem() { return null; }, setItem() {}, removeItem() {} };
require('../www/av-store.js');
const L = global.__avLogic;
const ui = fs.readFileSync(path.join(__dirname, '../www/av-ui.js'), 'utf8');
const manifest = fs.readFileSync(path.join(__dirname, '../android/app/src/main/AndroidManifest.xml'), 'utf8');
const html = fs.readFileSync(path.join(__dirname, '../www/index.html'), 'utf8');
const seg = { name: '001.mp4', label: '001', seq: 1 };
const meta = { fps: 25, mode: 'video', folderName: 'clips' };
const marks = { version: 1, marks: [
  { id: 'sr1', type: 'scene_ref', seg: '001', scene: '厨房' },
  { id: 'cr1', type: 'char_ref', seg: '001', at: 0, chars: [{ name: '甲' }] }
] };
let out = L.buildExport(meta, marks, [seg]);
let node = out.marks.find(m => m.target === '001');
assert(node && node.scene === '厨房', 'first-frame scene must export on segment node');
assert(!node.points.some(p => p.type === 'split' || p.type === 'multiframe'), 'scene must not invent a point');
assert(!JSON.stringify(out).includes('scene_ref'), 'internal marker must not leak to exported JSON');
assert.strictEqual(marks.marks[0].scene, '厨房', 'export must not mutate saved marks');
marks.marks = marks.marks.filter(m => m.type !== 'scene_ref');
out = L.buildExport(meta, marks, [seg]);
node = out.marks.find(m => m.target === '001');
assert(node && !Object.hasOwn(node, 'scene'), 'clearing selection must remove scene field');
assert(/onScene: function \(\) \{ setPointSceneAt\(tgt\.seg, tgt\.frame\); \}/.test(ui), 'tag page must pass resolved target');
assert(/var first = !mf && !sp && fr === 0;/.test(ui), 'normal tag frame should resolve first frame');
assert(/windowSoftInputMode="adjustResize"/.test(manifest), 'Android WebView keyboard must resize');
assert(/av-store\.js\?v=141/.test(html), 'updated export must not be served from old cache');
console.log('v141 scene first-frame + Android resize: PASS');

const test = require('node:test');
const assert = require('node:assert');
const COMMON_FPS = [23.976, 24, 25, 29.97, 30, 48, 50, 59.94, 60];

// v155 最近匹配版（与 av-ui.js requestNativeMeta 一致）
function snapNew(raw) {
  if (!(raw > 1 && raw <= 240)) return raw;
  let bf = null, bd = Infinity;
  for (const f of COMMON_FPS) {
    const d = Math.abs(raw - f);
    if (d < bd) { bd = d; bf = f; }
  }
  if (bf && bd / bf < 0.025) return bf;
  return raw;
}

// 旧版（v154 及之前）：取第一个命中
function snapOld(raw) {
  if (!(raw > 1 && raw <= 240)) return raw;
  for (const f of COMMON_FPS) {
    if (Math.abs(raw - f) / f < 0.025) return f;
  }
  return raw;
}

test('24fps 源的设备取整误差 23.990 吸附到 24（本次 bug 反证）', () => {
  assert.strictEqual(snapNew(23.990), 24);
  assert.notStrictEqual(snapOld(23.990), 24); // 旧版确实错吸到 23.976
});
test('真 23.976 源保持 23.976', () => {
  assert.strictEqual(snapNew(23.976), 23.976);
  assert.strictEqual(snapNew(23.975), 23.976);
  assert.strictEqual(snapNew(23.980), 23.976);
});
test('29.97 附近不受影响（v45p 回归）', () => {
  assert.strictEqual(snapNew(29.972), 29.97);
  assert.strictEqual(snapNew(30.0), 30);
  assert.strictEqual(snapNew(29.90), 29.97);
});
test('偏差超出 2.5% 不吸附', () => {
  assert.strictEqual(snapNew(24.7), 25);   // 24.7 离 25 差 1.2%，在容差内，吸到最近候选 25
  assert.strictEqual(snapNew(25.8), 25.8); // 距 25/26 均超容差（列表无 26）
  assert.strictEqual(snapNew(23.0), 23.0); // 距 23.976 超容差
});
test('非法值不动', () => {
  assert.strictEqual(snapNew(0), 0);
  assert.strictEqual(snapNew(500), 500);
  assert.strictEqual(snapNew(1), 1);
});

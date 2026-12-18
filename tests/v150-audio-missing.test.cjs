'use strict';
/* v150: replay boss's bound-group auAll=0; unique local alternate only; no silent JSON fallback. */
const fs = require('fs');
const vm = require('vm');
const assert = require('assert');
const path = require('path');
const src = fs.readFileSync(path.join(__dirname, '../www/av-ui.js'), 'utf8');
const block = src.slice(src.indexOf('function audioEntryName(name)'), src.indexOf('async function buildCharGroupEntries(names)'));
assert(block.startsWith('function audioEntryName'));
const name = 'claude-佐仓杏子-战斗形态-定稿';
async function run(groups, records) {
  const logs = [];
  const ctx = { S: { meta: { charGroupRef: 'bound' } }, window: {
    CCG: { get: id => groups.find(g => g.id === id)?.data, list: () => groups },
    ASSETS: { auAll: async id => records[id] || {} }
  }, dlog: x => logs.push(x), toast: () => {}, Uint8Array, Object, String };
  vm.createContext(ctx);
  vm.runInContext(block + '\nthis.build = buildAudioEntries;', ctx);
  return { result: await ctx.build([name]), logs };
}
(async () => {
  const group = (id, cardId) => ({ id, name: id, data: { cards: [{ id: cardId, name }] } });
  const rec = { bytes: new Uint8Array([1,2,3]), ext: 'mp3' };
  const bound = group('bound', 'c1');
  let r = await run([bound], { bound: {} });
  assert.equal(r.result.count, 0); assert.equal(r.result.missing.length, 1);
  r = await run([bound, group('other','c2')], { bound: {}, other: { c2: rec } });
  assert.equal(r.result.count, 1); assert.deepEqual(Array.from(r.result.entries['chars_full/' + name + '.mp3']), [1,2,3]);
  assert(r.logs.some(x => x.includes('audio fallback')));
  r = await run([bound, group('other','c2'), group('other2','c3')], { other: { c2:rec }, other2: { c3:rec } });
  assert.equal(r.result.count, 0); assert(r.logs.some(x => x.includes('audio ambiguous')));
  assert(src.includes("entries[isAudioMode ? 'marks-audio.json' : 'marks.json']"));
  assert(src.includes('if (isAudioMode && (!refNames.length || !audioPack || audioPack.count !== refNames.length || audioPack.unsafe.length))'));
  assert(src.indexOf('export: audio blocked missing=') < src.indexOf('var needZip = maskCount > 0'));
  console.log('V150 PASS missing/unique-fallback/ambiguous/name/block-before-share');
})().catch(e => { console.error(e); process.exitCode = 1; });

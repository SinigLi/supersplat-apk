/* F-10 说话人自动绑定单测
 *
 * 这里刻意不测「有没有这个函数」，而是测「批量刷完之后数据长什么样」——
 * 阶段 1 的教训就是断言盯代码字面不盯数据结果，导致假绿灯。
 *
 * 五件事：
 *   1) speakersIndex 从 anchors 取说话人（不是从 marks），排序自然
 *   2) applySpeaker 真的把该说话人的每一段都刷成同一个角色卡
 *   3) applySpeaker 不碰 text_new / regen（说话人 ≠ 这段说什么）
 *   4) restoreSpeaker 只删自己绑的单角色段，多角色段留下
 *   5) speakerMap 持久化能来回读
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const WWW = path.join(__dirname, '..', 'www');

function makeSandbox() {
    const store = {};
    const sb = {
        window: {},
        localStorage: {
            getItem: (k) => (k in store ? store[k] : null),
            setItem: (k, v) => { store[k] = String(v); },
            removeItem: (k) => { delete store[k]; }
        },
        console, Date, Math, Number, String, JSON, Object, Array, isFinite, parseInt, parseFloat
    };
    sb.window = sb;
    vm.createContext(sb);
    vm.runInContext(fs.readFileSync(path.join(WWW, 'av-audio-store.js'), 'utf8'), sb);
    return { sb, store, AS: sb.window.__avAudioStore };
}

let pass = 0, fail = 0;
function ok(label, cond, extra) {
    if (cond) { pass++; console.log('  PASS ' + label); }
    else { fail++; console.log('  FAIL ' + label + (extra ? '  | ' + extra : '')); }
}

/* ---------- 1. speakersIndex ---------- */
console.log('\n[1] speakersIndex 从 anchors 取说话人');
{
    const { AS } = makeSandbox();
    const anchors = {
        'auto-1': { start_seconds: 0, duration: 2, speaker: 'spk10', text: 'a' },
        'auto-2': { start_seconds: 2, duration: 2, speaker: 'spk2', text: 'b' },
        'auto-3': { start_seconds: 4, duration: 2, speaker: 'spk2', text: 'c' },
        'auto-4': { start_seconds: 6, duration: 2, speaker: '', text: 'd' }
    };
    const rows = AS.speakersIndex(anchors, {});
    ok('两个说话人（空说话人不进列表）', rows.length === 2, JSON.stringify(rows.map(r => r.speaker)));
    ok('自然排序 spk2 在 spk10 前', rows[0].speaker === 'spk2' && rows[1].speaker === 'spk10',
        JSON.stringify(rows.map(r => r.speaker)));
    ok('spk2 段数 = 2', rows[0].count === 2, String(rows[0].count));
    ok('spk2 段列表正确', JSON.stringify(rows[0].segs) === JSON.stringify(['auto-2', 'auto-3']),
        JSON.stringify(rows[0].segs));
    ok('unlabeledSpeakerCount = 1', AS.unlabeledSpeakerCount(anchors) === 1);
    ok('未绑定时 card 为 null', rows[0].card === null);
}

/* ---------- 2. applySpeaker 批量刷 ---------- */
console.log('\n[2] applySpeaker 批量刷所有段');
{
    const { AS } = makeSandbox();
    const anchors = {
        'auto-1': { start_seconds: 0, duration: 2, speaker: 'spk1' },
        'auto-2': { start_seconds: 2, duration: 2, speaker: 'spk1' },
        'auto-3': { start_seconds: 4, duration: 2, speaker: 'spk2' }
    };
    const marks = { version: 1, marks: [] };
    const card = { cardId: 'c-1', name: '阿明', global_desc: 'D', prompt_extend: 'P' };
    const r = AS.applySpeaker(marks, anchors, ['auto-1', 'auto-2'], card);

    ok('changed = 2', r.changed === 2, JSON.stringify(r));
    ok('created = 2（原本没标注）', r.created === 2, JSON.stringify(r));
    ok('两段都生成 char_ref', marks.marks.filter(m => m.type === 'char_ref').length === 2);
    const m1 = AS.segCharRef(marks, 'auto-1');
    const r1 = AS.segRangeList(marks, 'auto-1', 2);
    ok('char_ref 挂的是这张卡', r1.length === 1 && r1[0].cardId === 'c-1', JSON.stringify(r1));
    ok('全局描述带过去了', r1[0] && r1[0].global_desc === 'D');
    ok('锚点秒写进去了', m1 && m1.start_seconds === 0);
    ok('第三段没被动', AS.segCharRef(marks, 'auto-3') === null);

    /* 重复应用 → 覆盖而不是叠加 */
    const r2 = AS.applySpeaker(marks, anchors, ['auto-1', 'auto-2'], { cardId: 'c-2', name: '小红' });
    ok('二次应用仍只有 2 条 char_ref（覆盖非叠加）',
        marks.marks.filter(m => m.type === 'char_ref').length === 2,
        String(marks.marks.filter(m => m.type === 'char_ref').length));
    ok('二次应用记为 replaced=2', r2.replaced === 2, JSON.stringify(r2));
    const r2list = AS.segRangeList(marks, 'auto-1', 2);
    ok('角色变成新卡', r2list[0] && r2list[0].cardId === 'c-2', JSON.stringify(r2list));
    ok('每段只有 1 个区间（没堆成两个角色）', r2list.length === 1, String(r2list.length));
}

/* ---------- 3. 不碰 text_new / regen ---------- */
console.log('\n[3] 绑说话人不影响「这段说什么」');
{
    const { AS } = makeSandbox();
    const anchors = { 'auto-1': { start_seconds: 0, speaker: 'spk1' } };
    const marks = { version: 1, marks: [] };
    AS.applySpeaker(marks, anchors, ['auto-1'], { cardId: 'c-1', name: 'A' });
    const m = AS.segCharRef(marks, 'auto-1');
    m.text_new = '改过的台词';
    m.regen = true;

    AS.applySpeaker(marks, anchors, ['auto-1'], { cardId: 'c-9', name: 'B' });
    const m2 = AS.segCharRef(marks, 'auto-1');
    ok('换绑后 text_new 仍在', m2.text_new === '改过的台词', String(m2.text_new));
    ok('换绑后 regen 仍在', m2.regen === true);
    const lst3 = AS.segRangeList(marks, 'auto-1', null);
    ok('角色确已换成 B', lst3[0] && lst3[0].cardId === 'c-9', JSON.stringify(lst3));
}

/* ---------- 4. restoreSpeaker 只还原自己绑的 ---------- */
console.log('\n[4] 还原只删自己的，多角色段留下');
{
    const { AS } = makeSandbox();
    const anchors = {
        'auto-1': { start_seconds: 0, speaker: 'spk1' },
        'auto-2': { start_seconds: 2, speaker: 'spk1' },
        'auto-3': { start_seconds: 4, speaker: 'spk1' }
    };
    const marks = { version: 1, marks: [] };
    const card = { cardId: 'c-1', name: 'A' };
    AS.applySpeaker(marks, anchors, ['auto-1', 'auto-2'], card);
    /* v94：第三段人工切成两个区间，各一个人（原来那种「一段两人」已不再允许） */
    marks.marks.push({ id: 'sp-3', type: 'split', seg: 'auto-3', at: 1 });
    AS.setRangeChar(marks, 'auto-3', 0, { cardId: 'c-1', name: 'A' }, { start_seconds: 4, duration: 2 });
    AS.setRangeChar(marks, 'auto-3', 1, { cardId: 'c-x', name: 'X' }, { start_seconds: 4, duration: 2 });

    const r = AS.restoreSpeaker(marks, anchors, ['auto-1', 'auto-2', 'auto-3'], card);
    ok('restored = 2', r.restored === 2, JSON.stringify(r));
    ok('kept = 1（多角色段保住）', r.kept === 1, JSON.stringify(r));
    ok('auto-1 标签已删', AS.segCharRef(marks, 'auto-1') === null);
    const l3 = AS.segRangeList(marks, 'auto-3', 2);
    ok('auto-3 仍有两个区间角色', l3.length === 2, JSON.stringify(l3));
}

/* ---------- 5. speakerMap 持久化 ---------- */
console.log('\n[5] speakerMap 持久化');
{
    const { AS, store } = makeSandbox();
    ok('初始为空对象', JSON.stringify(AS.loadSpeakerMap('P1')) === '{}');
    AS.saveSpeakerMap('P1', { spk1: { cardId: 'c-1', name: 'A' } });
    const back = AS.loadSpeakerMap('P1');
    ok('读回来能看见', back.spk1 && back.spk1.cardId === 'c-1');
    ok('写的是独立键', 'av-P1-spkmap' in store);
    ok('不同工程互不干扰', JSON.stringify(AS.loadSpeakerMap('P2')) === '{}');
    /* 损坏数据当空 */
    store['av-P3-spkmap'] = '{oops';
    ok('损坏时返回空而不是抛', JSON.stringify(AS.loadSpeakerMap('P3')) === '{}');
}

/* ---------- 6. segsBoundTo ---------- */
console.log('\n[6] segsBoundTo 反映实际绑定状态');
{
    const { AS } = makeSandbox();
    const marks = { version: 1, marks: [] };
    const anchors = { a1: { start_seconds: 0, speaker: 's' }, a2: { start_seconds: 1, speaker: 's' } };
    AS.applySpeaker(marks, anchors, ['a1'], { cardId: 'c-1', name: 'A' });
    ok('只报真正绑上的段', JSON.stringify(AS.segsBoundTo(marks, ['a1', 'a2'], 'c-1')) === '["a1"]');
    ok('别的卡报空', AS.segsBoundTo(marks, ['a1', 'a2'], 'c-other').length === 0);
}

console.log('\n=== 阶段2: ' + pass + '/' + (pass + fail) + ' === ' + (fail ? 'FAIL' : 'ALL PASS') + ' ===');
process.exit(fail ? 1 : 0);

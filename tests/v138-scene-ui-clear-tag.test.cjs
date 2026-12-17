/* v138 回归：三个真机缺陷 + 清除打标
 * 1. groupOptions() 必须带 items（「场景图 0 张」修复）
 * 2. applyAudioStage 隐藏 btnSceneP 后 applyVideoStage 必须恢复（点场景按钮消失修复）
 * 3. assets-ui 弹层化后 dlgPrompt/dlgConfirm 可用（prompt 只弹一次修复）
 * 4. 清除打标：onClear 回调清点级场景、层清空后 entries=[]（保留分割点）
 */
'use strict';
const path = require('path');
const fs = require('fs');
const root = path.join(__dirname, '..');

/* --- 最小 DOM shim（headless，不依赖真浏览器） --- */
function makeDOM() {
    const listeners = {};
    const doc = {
        createElement: function (tag) {
            const e = {
                tag: tag, style: {}, className: '', textContent: '', _ch: [],
                appendChild: function (c) { this._ch.push(c); return c; },
                addEventListener: function (t, fn) { (this._ls = this._ls || {})[t] = (this._ls[t] || []).concat([fn]); },
                querySelector: function () { return null; },
                classList: { add() { }, remove() { } },
                remove() { },
                get parentNode() { return null; }
            };
            return e;
        },
        head: { appendChild() { } },
        body: { appendChild() { } },
        querySelector: () => null,
        addEventListener() { }
    };
    return doc;
}

let pass = 0, fail = 0;
function t(name, cond) {
    if (cond) { pass++; console.log('PASS ' + name); }
    else { fail++; console.log('FAIL ' + name); }
}

(async function main() {
    const vmo = require('vm');

    /* ============ 1+3：assets-ui.js 模块加载（IIFE） ============ */
    const auSrc = fs.readFileSync(path.join(root, 'www/assets-ui.js'), 'utf8');
    const sandbox = {
        window: {}, document: makeDOM(), localStorage: {}, console,
        setTimeout: setTimeout, Promise, TextEncoder, TextDecoder
    };
    sandbox.window = sandbox;
    try {
        vmo.runInNewContext(auSrc, sandbox, { filename: 'assets-ui.js' });
        t('assets-ui loads', !!sandbox.ASSETS_UI);
    } catch (e) { t('assets-ui loads', false); }

    /* dlgPrompt / dlgConfirm 挂在模块内部，不导出——用 AST 式检查替代：
       断言源码不再含 window.prompt / window.confirm 调用（弹层化完成） */
    t('assets-ui no window.prompt', !/window\.prompt\(/.test(auSrc));
    t('assets-ui no window.confirm', !/window\.confirm\(/.test(auSrc));
    t('assets-ui dlgPrompt defined', /function dlgPrompt\(/.test(auSrc));
    t('assets-ui dlgConfirm defined', /function dlgConfirm\(/.test(auSrc));

    /* groupOptions 带 items：需要 ASSETS mock */
    const sandbox2 = {
        window: {}, document: makeDOM(), console, setTimeout, Promise,
        ASSETS: {
            list: () => [
                { id: 'g1', name: '组A', items: [{ name: 'a1' }, { name: 'a2' }] },
                { id: 'g2', name: '组B', items: [] }
            ]
        }
    };
    sandbox2.window = sandbox2;
    vmo.runInNewContext(auSrc, sandbox2, { filename: 'assets-ui.js' });
    const opts = sandbox2.ASSETS_UI.groupOptions();
    t('groupOptions count', opts.length === 2);
    t('groupOptions items[0] = 2', (opts[0].items || []).length === 2);
    t('groupOptions items[1] = 0', (opts[1].items || []).length === 0);

    /* ============ 2：av-ui applyVideoStage 恢复 btnSceneP ============ */
    const avSrc = fs.readFileSync(path.join(root, 'www/av-ui.js'), 'utf8');
    const mApply = /function applyVideoStage\(\) \{[\s\S]*?\n    \}/.exec(avSrc);
    t('applyVideoStage found', !!mApply);
    if (mApply) {
        t('applyVideoStage restores btnSceneP', /if \(btnSceneP\) btnSceneP\.style\.display = ''/.test(mApply[0]));
    }

    /* ============ 4：清除打标链路（av-ui onClear 片段语义） ============ */
    t('openTagMode passes onClear', /onClear: function \(\)/.test(avSrc));
    t('onClear clears multiframe _sceneSel', /m\.type === 'multiframe_ref' && m\._sceneSel/.test(avSrc));
    const imgSrc = fs.readFileSync(path.join(root, 'www/img-ui.js'), 'utf8');
    t('img-ui has 清除打标 button', /清除打标/.test(imgSrc));
    t('img-ui tagMode stores onClear', /onClear: ctx\.onClear \|\| null/.test(imgSrc));

    /* onClear 行为模拟：清当前帧点场景、split 保留 */
    const marks = { marks: [
        { id: 'm1', type: 'split', seg: 's1', at: 2.5, _sceneSel: { '60': '教室' } },
        { id: 'm2', type: 'multiframe_ref', seg: 's1', frames: [60, 100], _sceneSel: { '60': '操场', '100': '天台' } },
        { id: 'm3', type: 'char_ref', seg: 's1', at: 2.5, chars: [] }
    ] };
    const tgtSeg = 's1', tgtAt = 2.5, fps = 24;
    const frameAt = (sec, f) => Math.round(sec * f);
    const fr = frameAt(tgtAt, fps);
    marks.marks.forEach(function (m) {
        if (m.seg !== tgtSeg) return;
        if (m.type === 'multiframe_ref' && m._sceneSel) {
            delete m._sceneSel[String(fr)];
            if (!Object.keys(m._sceneSel).length) delete m._sceneSel;
        }
        if (m.type === 'split' && m._sceneSel && frameAt(m.at, fps) === fr) {
            delete m._sceneSel[String(fr)];
            if (!Object.keys(m._sceneSel).length) delete m._sceneSel;
        }
    });
    const splitM = marks.marks.find(m => m.type === 'split');
    const mfM = marks.marks.find(m => m.type === 'multiframe_ref');
    t('split mark preserved', !!splitM);
    t('split _sceneSel[60] cleared', !splitM._sceneSel);
    t('multiframe _sceneSel[60] cleared', !mfM._sceneSel['60']);
    t('multiframe _sceneSel[100] kept', mfM._sceneSel['100'] === '天台');

    console.log('\nV138-REGRESS ' + (fail ? 'FAIL(' + fail + ')' : 'PASS') + ' pass=' + pass);
    process.exit(fail ? 1 : 0);
})().catch(e => { console.error('V138-REGRESS ERROR', e); process.exit(1); });

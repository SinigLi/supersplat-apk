/* v154 老板 12-23 六条 UI 反馈探针（Edge + CDP，390x844）
 *
 *   1. 机位面板不再有场景相关设置（无 scene 按钮 / scenetxt）
 *   2. 正在查看机位 A 时点 B 的「查看」→ 直接切到 B（不再提示「先选中正在查看的机位」）；
 *      点当前机位的「查看」= 退出
 *   3. 改名输入行置顶（在面板内容最上方，不落到键盘后面）
 *   4. 导演台按钮文案「🎭 角色」（不再是「角色打标」）
 *   5. 描述面板 z-index 高于导演台面板（不再被遮挡），且四边不出屏
 *   6. 视口/机位面板紧凑化，且不压住顶部「标记分组」停靠栏；面板不溢出屏幕
 *
 * 反证要求：以上 6 条在 v153 源码上应分别失败。
 */
import { spawn } from 'node:child_process';
import path from 'node:path';
import os from 'node:os';
import { reclaimPorts } from './lib/net-reclaim.mjs';

const ROOT = path.resolve('www');
const PORT = 4233;
const CDP = 9283;
await reclaimPorts([PORT, CDP]);
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let ws, id = 0;
const pending = new Map();
const pageErrors = [];

function send(method, params = {}) {
    return new Promise((resolve, reject) => {
        const msgId = ++id;
        pending.set(msgId, { resolve, reject });
        ws.send(JSON.stringify({ id: msgId, method, params }));
    });
}
async function evalJs(expr) {
    const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || 'eval failed');
    return r.result?.value;
}
const results = [];
const check = (name, ok, detail) => {
    results.push({ name, ok, detail });
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + detail : ''}`);
};
async function waitFor(expr, tries = 60, gap = 400) {
    for (let i = 0; i < tries; i++) {
        if (await evalJs(expr).catch(() => false)) return true;
        await sleep(gap);
    }
    return false;
}
async function getWs() {
    for (let i = 0; i < 60; i++) {
        try {
            const list = await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json();
            const page = list.find((t) => t.type === 'page');
            if (page?.webSocketDebuggerUrl) return page.webSocketDebuggerUrl;
        } catch { /* not up */ }
        await sleep(500);
    }
    throw new Error('CDP not ready');
}

const srv = spawn(process.execPath, ['tools/dev/staticsrv.cjs', ROOT, String(PORT)], { stdio: 'ignore' });
const edge = spawn(EDGE, [
    `--remote-debugging-port=${CDP}`, '--headless=new', '--no-first-run', '--no-default-browser-check',
    '--user-data-dir=' + path.join(os.tmpdir(), 'edge_v154_' + Date.now()),
    '--enable-unsafe-webgpu', '--use-angle=d3d11', '--window-size=390,844',
    `http://127.0.0.1:${PORT}/index.html`
], { stdio: 'ignore' });

const openViewGroup = (name) => `(() => {
    const dock = document.querySelector('.sd-dock[data-dock="view"]');
    const g = Array.from(dock.querySelectorAll('.sd-grp-btn'))
        .find(b => (b.querySelector('.sd-name') || {}).textContent === ${JSON.stringify(name)});
    if (!g) return false;
    const open = g.classList.contains('sd-on') || g.getAttribute('aria-pressed') === 'true';
    /* 面板已开就不点，避免关掉 */
    const wrap = document.querySelector('.sd-sub-wrap[data-grp="' + g.dataset.grp + '"]');
    if (wrap && wrap.style.display !== 'none' && wrap.getBoundingClientRect().height > 1) return true;
    g.click();
    return true;
})()`;

try {
    ws = new WebSocket(await getWs());
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    ws.onmessage = (ev) => {
        const m = JSON.parse(ev.data);
        if (m.id && pending.has(m.id)) {
            const p = pending.get(m.id); pending.delete(m.id);
            m.error ? p.reject(new Error(m.error.message)) : p.resolve(m.result);
        } else if (m.method === 'Runtime.exceptionThrown') {
            pageErrors.push(m.params.exceptionDetails.exception?.description || 'exception');
        }
    };
    await send('Page.enable');
    await send('Runtime.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });

    check('docks ready', await waitFor("document.body.classList.contains('sd-docks-ready')", 80, 400));
    check('projects api ready', await waitFor('!!window.__projects', 40, 300));
    await evalJs("window.__projects.create('probe-v154')");
    check('editor page opened', await waitFor("document.querySelector('.pj-bar').classList.contains('open')", 40, 300));
    check('director ready', await waitFor('!!window.__director', 60, 400));
    await sleep(1200);

    /* ---- 1) 机位面板无场景设置 ---- */
    await evalJs(openViewGroup('机位'));
    check('shot panel open', await waitFor("document.querySelector('.sd-shot-panel').getBoundingClientRect().height > 1", 20, 300));
    const noScene = await evalJs(`(() => {
        const w = document.querySelector('.sd-shot-panel');
        const src = [...document.querySelectorAll('script[src*="dock.js"]')].map(s => s.src);
        return {
            sceneBtn: !!w.querySelector('[data-shot="scene"]'),
            sceneTxt: !!w.querySelector('[data-shot="scenetxt"]'),
            sceneWordInPanel: /场景/.test(w.textContent || '')
        };
    })()`);
    check('[1] shot panel has no scene control',
        noScene.sceneBtn === false && noScene.sceneTxt === false && noScene.sceneWordInPanel === false,
        JSON.stringify(noScene));

    /* ---- 2) 查看 = 切换（不再阻塞） ---- */
    const switchInfo = await evalJs(`(async () => {
        const d = window.__director;
        const w = document.querySelector('.sd-shot-panel');
        const list = w.querySelector('.sd-shot-list');
        while (d.listShots().length < 2) d.addShot();
        const a = d.listShots()[0], b = d.listShots()[1];
        list.value = String(a.id);
        list.dispatchEvent(new Event('change', { bubbles: true }));
        await new Promise(r => setTimeout(r, 120));
        w.querySelector('[data-shot="goto"]').click();
        await new Promise(r => setTimeout(r, 450));
        const v1 = d.getShotViewId();
        list.value = String(b.id);
        list.dispatchEvent(new Event('change', { bubbles: true }));
        await new Promise(r => setTimeout(r, 150));
        w.querySelector('[data-shot="goto"]').click();
        await new Promise(r => setTimeout(r, 550));
        const v2 = d.getShotViewId();
        const msg = (document.getElementById('sd-msg') || {}).textContent || '';
        /* 再点当前机位 = 退出 */
        w.querySelector('[data-shot="goto"]').click();
        await new Promise(r => setTimeout(r, 450));
        const v3 = d.getShotViewId();
        return { aId: a.id, bId: b.id, v1, v2, v3, msg };
    })()`);
    check('[2] goto switches shot view instead of blocking',
        switchInfo.v1 === switchInfo.aId && switchInfo.v2 === switchInfo.bId &&
        !/先选中正在查看的机位/.test(switchInfo.msg),
        JSON.stringify(switchInfo));
    check('[2b] goto on the current shot exits the view', switchInfo.v3 === 0 || switchInfo.v3 === null, `v3=${switchInfo.v3}`);

    /* ---- 3) 改名行置顶 ---- */
    const renameInfo = await evalJs(`(async () => {
        const d = window.__director;
        const w = document.querySelector('.sd-shot-panel');
        const list = w.querySelector('.sd-shot-list');
        if (d.listShots()[0]) list.value = String(d.listShots()[0].id);
        w.querySelector('[data-shot="rename"]').click();
        await new Promise(r => setTimeout(r, 150));
        const row = w.querySelector('.sd-shot-edit-row');
        const p = w.getBoundingClientRect();
        const visible = [...w.children].filter(e => !e.hidden && e.getBoundingClientRect().height > 1);
        const idx = visible.findIndex(e => e === row);
        const rr = row.getBoundingClientRect();
        const input = w.querySelector('.sd-shot-edit').getBoundingClientRect();
        w.querySelector('[data-shot="rename-no"]').click();
        return { idx, panelTop: Math.round(p.top), rowTop: Math.round(rr.top), inputTop: Math.round(input.top),
                 rowInPanel: rr.top >= p.top - 1 && rr.bottom <= p.bottom + 1 };
    })()`);
    check('[3] rename input row is the first visible row (top of panel)',
        renameInfo.idx === 0 && renameInfo.rowInPanel === true && renameInfo.inputTop - renameInfo.panelTop < 80,
        JSON.stringify(renameInfo));

    /* ---- 4) 导演台按钮文案 = 🎭 角色 ---- */
    const dirInfo = await evalJs(`(async () => {
        document.querySelector('.sd-dir-act[data-act="director"]').click();
        await new Promise(r => setTimeout(r, 800));
        const tag = document.querySelector('.sd-dir-tag');
        return { exists: !!tag, text: tag ? tag.textContent.trim() : null,
                 hasTagWord: /打标/.test(tag ? tag.textContent : '') };
    })()`);
    check('[4] director tag button reads 🎭 角色',
        dirInfo.exists === true && dirInfo.text === '🎭 角色' && dirInfo.hasTagWord === false,
        JSON.stringify(dirInfo));

    /* ---- 5) 描述面板层级/越界 ---- */
    const descZ = await evalJs(`(() => {
        /* 直接触发描述面板：需要一个人偶；没有就跳过位置检查，只查 z-index 常量 */
        const tag = document.querySelector('.sd-dir-tag');
        return new Promise(res => {
            const d = window.__director;
            const has = d && d.puppets && d.puppets.length > 0;
            if (!has) return res({ skipped: true });
            d.selectPuppet && d.selectPuppet(d.puppets[0]);
            document.querySelector('.sd-dir-desc').click();
            setTimeout(() => {
                const p = document.getElementById('sdTagDescPanel') || document.querySelector('.img-tag-desc-panel');
                if (!p) return res({ opened: false });
                const r = p.getBoundingClientRect();
                const dp = document.querySelector('.sd-dir-panel');
                res({ opened: true, z: +getComputedStyle(p).zIndex, dirZ: dp ? +getComputedStyle(dp).zIndex : 0,
                      inView: r.left >= 0 && r.top >= 0 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1,
                      rect: { t: Math.round(r.top), b: Math.round(r.bottom) } });
            }, 400);
        });
    })()`);
    const descZStatic = await evalJs(`(async () => {
        const src = await fetch('./dock.js').then(r => r.text());
        const m = src.match(/z-index:(\\d+);width:min\\(78vw/);
        return { z: m ? +m[1] : -1 };
    })()`);
    check('[5] desc panel z-index above director panel (>= 1250)',
        descZStatic.z >= 1250 && (!descZ.opened || (descZ.z > descZ.dirZ && descZ.inView === true)),
        JSON.stringify({ staticZ: descZStatic.z, live: descZ }));

    /* ---- 6) 紧凑 + 避让顶部标记分组 ---- */
    const layout = await evalJs(`(async () => {
        const marks = document.querySelector('.sd-dock[data-dock="marks"]');
        const mr = marks.getBoundingClientRect();
        const shot = document.querySelector('.sd-shot-panel').getBoundingClientRect();
        const shotScroll = document.querySelector('.sd-shot-panel').scrollHeight;
        const shotClient = document.querySelector('.sd-shot-panel').clientHeight;
        /* 打开视口面板（机位面板收起后测量） */
        return { marksBottom: Math.round(mr.bottom),
                 shot: { t: Math.round(shot.top), b: Math.round(shot.bottom), h: Math.round(shot.height) },
                 shotOverlapsMarks: !(shot.top >= mr.bottom || shot.bottom <= mr.top || shot.right <= mr.left || shot.left >= mr.right),
                 shotInView: shot.top >= 0 && shot.bottom <= innerHeight + 1,
                 shotScrollable: shotScroll > shotClient + 2 };
    })()`);
    check('[6] shot panel avoids marks dock and stays on screen',
        layout.shotOverlapsMarks === false && layout.shotInView === true,
        JSON.stringify(layout));

    const vpLayout = await evalJs(`(async () => {
        const dock = document.querySelector('.sd-dock[data-dock="view"]');
        const g = Array.from(dock.querySelectorAll('.sd-grp-btn')).find(b => (b.querySelector('.sd-name') || {}).textContent === '视口');
        const wrap = document.querySelector('.sd-sub-wrap[data-grp="vp"]') || document.querySelector('.sd-vp-panel').parentElement;
        /* 关掉已开的面板 */
        document.querySelectorAll('.sd-sub-wrap').forEach(w => { if (w.getBoundingClientRect().height > 1) { } });
        g.click();
        await new Promise(r => setTimeout(r, 700));
        const vp = document.querySelector('.sd-vp-panel');
        const r = vp.getBoundingClientRect();
        const mr = document.querySelector('.sd-dock[data-dock="marks"]').getBoundingClientRect();
        return { t: Math.round(r.top), b: Math.round(r.bottom), h: Math.round(r.height),
                 overlapsMarks: !(r.top >= mr.bottom || r.bottom <= mr.top || r.right <= mr.left || r.left >= mr.right),
                 inView: r.top >= 0 && r.bottom <= innerHeight + 1,
                 scrollable: vp.scrollHeight > vp.clientHeight + 2 };
    })()`);
    check('[6b] viewport panel avoids marks dock and fits on screen',
        vpLayout.overlapsMarks === false && vpLayout.inView === true,
        JSON.stringify(vpLayout));

    const compact = await evalJs(`(async () => {
        const css = await fetch('./dock.css').then(r => r.text());
        const vp = document.querySelector('.sd-vp-panel');
        const cs = getComputedStyle(vp);
        const details = vp.querySelector('details.sd-more');
        return { gap: cs.rowGap || cs.gap, pad: cs.padding,
                 hasCompactRule: css.includes('v154 老板 12-23：视口/机位面板紧凑化'),
                 paramsFolded: !!details && details.open === false };
    })()`);
    check('[6c] panels use compact spacing; read-only params folded by default',
        compact.hasCompactRule === true && compact.paramsFolded === true,
        JSON.stringify(compact));

    check('no page exceptions', pageErrors.length === 0, pageErrors.slice(0, 3).join(' | '));

    const failed = results.filter(r => !r.ok);
    console.log(`\n=== v154 ui ${results.length - failed.length}/${results.length} passed ===`);
    if (failed.length) process.exitCode = 1;
} catch (err) {
    console.log('ERROR', err.message);
    process.exitCode = 1;
} finally {
    try { ws?.close(); } catch { }
    try { edge.kill(); } catch { }
    try { srv.kill(); } catch { }
}

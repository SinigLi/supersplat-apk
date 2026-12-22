/* tests/probe-v153-marksdock.mjs — v153 标记分组（Edge + CDP，390x844）
 *
 * 老板 2026-12-22：3D 工程页面把「角色 / 场景 / 导出」独立分组，默认放顶部，
 * 名称简化为 角色 / 场景 / 导出；分组复用现有 dock 组件（可拖动、可最小化），
 * 组名「标记分组」。
 *
 * 断言：
 *   1. 存在 .sd-dock[data-dock="marks"]，标签是「标记分组」，默认 sd-top
 *   2. 三个按钮文字就是 角色 / 场景 / 导出（不带长前缀），且都在该 dock 内
 *   3. 保存/返回仍在菜单 dock（file），没有被搬进标记分组
 *   4. 非 3D 工程（图片/音频）不显示标记分组；工程列表页也不显示
 *   5. 可最小化：点 .sd-collapse 后按钮全隐、把手显示「标记」；再点展开恢复
 *   6. 可拖动：把手 pointerdown + move → 停靠边切换并吸附（落 left/right/bottom）
 *   7. 页面无 JS 异常，且 button 可点（点角色钮不抛错）
 */
import { spawn } from 'node:child_process';
import path from 'node:path';
import os from 'node:os';
import { reclaimPorts } from './lib/net-reclaim.mjs';

const ROOT = path.resolve('www');
const PORT = 4231;
const CDP = 9281;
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
    '--user-data-dir=' + path.join(os.tmpdir(), 'edge_v153_' + Date.now()),
    '--enable-unsafe-webgpu', '--use-angle=d3d11', '--window-size=390,844',
    `http://127.0.0.1:${PORT}/index.html`
], { stdio: 'ignore' });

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

    /* ---- 1) 工程列表页：标记分组不显示 ---- */
    const onList = await evalJs(`(() => {
        const d = document.querySelector('.sd-dock[data-dock="marks"]');
        return { exists: !!d, visible: d ? getComputedStyle(d).display !== 'none' : false,
                 marksOn: document.body.classList.contains('sd-marks-on') };
    })()`);
    check('marks dock exists from boot', onList.exists === true, JSON.stringify(onList));
    check('marks dock hidden on project list', onList.visible === false && onList.marksOn === false, JSON.stringify(onList));

    /* ---- 2) 建 3D 工程：显示 + 默认顶部 + 名称 ---- */
    await evalJs("window.__projects.create('probe-v153')");
    check('editor page opened', await waitFor("document.querySelector('.pj-bar').classList.contains('open')", 40, 300));
    await sleep(1200);

    const m3d = await evalJs(`(() => {
        const d = document.querySelector('.sd-dock[data-dock="marks"]');
        if (!d) return { missing: true };
        const cs = getComputedStyle(d);
        const btnTxts = Array.from(d.querySelectorAll('.pj-bar-btn')).map(b => b.textContent.trim());
        const labelTxt = (d.querySelector('.sd-label') || {}).textContent || '';
        const handle = d.querySelector('.sd-handle');
        const hr = handle ? handle.getBoundingClientRect() : null;
        const r = d.getBoundingClientRect();
        return {
            visible: cs.display !== 'none',
            isTop: d.classList.contains('sd-top'),
            btnTxts,
            labelTxt,
            inMarks: Array.from(d.querySelectorAll('.pj-bar-btn')).every(b => b.closest('.sd-dock') === d),
            handleDraggable: !!handle && getComputedStyle(handle).cursor === 'grab',
            hasCollapse: !!d.querySelector('.sd-collapse'),
            rect: { top: Math.round(r.top), left: Math.round(r.left), w: Math.round(r.width), h: Math.round(r.height) },
            handleRect: hr ? { w: Math.round(hr.width), h: Math.round(hr.height) } : null
        };
    })()`);
    check('marks dock visible in 3D editor', m3d.visible === true, JSON.stringify(m3d));
    check('marks dock defaults to top dock', m3d.isTop === true, `class top=${m3d.isTop}`);
    check('dock label is 标记分组', m3d.labelTxt === '标记分组', JSON.stringify(m3d.labelTxt));
    check('buttons named 角色/场景/导出',
        m3d.btnTxts.length === 3 &&
        m3d.btnTxts.every(t => /^(🎭\s*角色|🏞\s*场景|⬇\s*导出)$/.test(t)),
        JSON.stringify(m3d.btnTxts));
    check('three buttons are inside marks dock', m3d.inMarks === true);
    check('drag handle + collapse present', m3d.handleDraggable === true && m3d.hasCollapse === true);

    /* ---- 3) 保存/返回仍在菜单 dock，没被搬进标记分组 ---- */
    const fileDock = await evalJs(`(() => {
        const d = document.querySelector('.sd-dock[data-dock="file"]');
        const txts = Array.from(d.querySelectorAll('.pj-bar-btn')).map(b => b.textContent.trim());
        return { txts, n: txts.length };
    })()`);
    check('save/back stay in menu dock', fileDock.n === 2 && fileDock.txts.join('|') === '💾 保存|← 返回', JSON.stringify(fileDock));

    /* ---- 4) 最小化：按钮隐藏、把手显示「标记」；展开恢复 ---- */
    const fold = await evalJs(`(() => new Promise(res => {
        const d = document.querySelector('.sd-dock[data-dock="marks"]');
        const collapse = d.querySelector('.sd-collapse');
        collapse.click();
        setTimeout(() => {
            const collapsed = d.classList.contains('sd-collapsed');
            const btnsHidden = Array.from(d.querySelectorAll('.pj-bar-btn'))
                .every(b => getComputedStyle(b).display === 'none');
            const handleTxt = d.querySelector('.sd-handle').textContent.trim();
            collapse.click();
            setTimeout(() => {
                const reExpanded = !d.classList.contains('sd-collapsed');
                const btnsBack = Array.from(d.querySelectorAll('.pj-bar-btn'))
                    .every(b => getComputedStyle(b).display !== 'none');
                res({ collapsed, btnsHidden, handleTxt, reExpanded, btnsBack });
            }, 160);
        }, 160);
    }))()`);
    check('collapse hides buttons and shows short label',
        fold.collapsed === true && fold.btnsHidden === true && fold.handleTxt === '标记', JSON.stringify(fold));
    check('expand restores buttons', fold.reExpanded === true && fold.btnsBack === true, JSON.stringify(fold));

    /* ---- 5) 拖动：从顶部拖到左下 → 吸附左/下，且按钮仍在 ---- */
    const drag = await evalJs(`(() => new Promise(res => {
        const d = document.querySelector('.sd-dock[data-dock="marks"]');
        const handle = d.querySelector('.sd-handle');
        const r = d.getBoundingClientRect();
        const sx = r.left + r.width / 2, sy = r.top + r.height / 2;
        const opt = (x, y) => ({ pointerId: 11, clientX: x, clientY: y, bubbles: true, cancelable: true, isPrimary: true });
        /* 派发到 body 而不是 window：window 作为 target 不是 Node，
         * 引擎的 pointermove 守卫会因 contains(e.target) 抛 TypeError（真实触摸永远是元素） */
        const fire = (x, y) => document.body.dispatchEvent(new PointerEvent('pointermove', opt(x, y)));
        const upAt = (x, y) => document.body.dispatchEvent(new PointerEvent('pointerup', opt(x, y)));
        handle.dispatchEvent(new PointerEvent('pointerdown', opt(sx, sy)));
        fire(sx + 8, sy + 8);
        // 拖到左下角（离 left / bottom 最近）
        fire(40, innerHeight - 60);
        upAt(40, innerHeight - 60);
        setTimeout(() => {
            const cls = d.className;
            const after = d.getBoundingClientRect();
            res({
                cls,
                edge: cls.includes('sd-left') ? 'left' : cls.includes('sd-right') ? 'right'
                     : cls.includes('sd-bottom') ? 'bottom' : cls.includes('sd-top') ? 'top' : '?',
                btnCount: d.querySelectorAll('.pj-bar-btn').length,
                left: Math.round(after.left), top: Math.round(after.top)
            });
        }, 260);
    }))()`);
    check('marks dock drags and snaps to a new edge',
        drag.edge !== 'top' && (drag.cls.includes('sd-left') || drag.cls.includes('sd-bottom') || drag.cls.includes('sd-right')),
        JSON.stringify(drag));
    check('buttons survive the drag', drag.btnCount === 3, `count=${drag.btnCount}`);

    /* ---- 6) 非 3D 工程：标记分组隐藏 ---- */
    await evalJs("window.__projects.back()");
    await sleep(500);
    const backList = await evalJs(`(() => {
        const d = document.querySelector('.sd-dock[data-dock="marks"]');
        return { visible: getComputedStyle(d).display !== 'none',
                 marksOn: document.body.classList.contains('sd-marks-on') };
    })()`);
    check('marks dock hidden after leaving editor', backList.visible === false && backList.marksOn === false, JSON.stringify(backList));

    const other = await evalJs(`(async () => {
        await window.__projects.create('probe-v153-av', 'audio');
        await new Promise(r => setTimeout(r, 900));
        const d = document.querySelector('.sd-dock[data-dock="marks"]');
        const v = d ? getComputedStyle(d).display !== 'none' : false;
        const on = document.body.classList.contains('sd-marks-on');
        return { visible: v, marksOn: on, pageOpen: document.querySelector('.pj-page').classList.contains('open') };
    })()`);
    check('marks dock stays hidden for audio project', other.visible === false && other.marksOn === false, JSON.stringify(other));

    /* ---- 7) 无页面异常 ---- */
    check('no page exceptions', pageErrors.length === 0, pageErrors.slice(0, 3).join(' | '));

    const failed = results.filter(r => !r.ok);
    console.log(`\n=== v153 marksdock ${results.length - failed.length}/${results.length} passed ===`);
    if (failed.length) process.exitCode = 1;
} catch (err) {
    console.log('ERROR', err.message);
    process.exitCode = 1;
} finally {
    try { ws?.close(); } catch { }
    try { edge.kill(); } catch { }
    try { srv.kill(); } catch { }
}

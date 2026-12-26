/* tests/v152-ticks-name.test.cjs — v152 两项改动（老板 2026-12-20 晚）
 *
 * 1) 分段点黄标：位置下移到轨道下半段（不再压住拆分点/多帧点）；
 *    间隔考虑续接帧：seg_frames=90, overlap=15 → 标记在 90/165/240/315...
 * 2) 角色卡属性面板：去掉「改名」按钮，名称输入即改（change/blur 保存），「完成」统一退出
 *
 * 反证：v151 的分段循环步进是 per（无 overlap 修正）、CSS 是 height:130% top:-15%、
 *       属性面板存在「改名」按钮——本套件三条在 v151 都必失败。
 */
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const WWW = path.join(ROOT, 'www');
let pass = 0, fail = 0;
function check(name, ok, extra) {
    if (ok) { pass++; console.log('PASS ' + name + (extra ? ' | ' + extra : '')); }
    else { fail++; console.log('FAIL ' + name + (extra ? ' | ' + extra : '')); }
}
const read = f => fs.readFileSync(path.join(WWW, f), 'utf8');
const av = read('av-ui.js');
const cg = read('cardgroups-ui.js');
const ih = read('index.html');

/* ---------- 1a. 黄标下移：CSS 覆盖（下半段） ---------- */
check('CSS：av-tick-seg 基础样式仍存在', /\.av-tick-seg \{ background: #ffb04d; width: 4px; border-radius: 2px; box-shadow: 0 0 4px rgba\(255,176,77,0\.8\); \}/.test(av));
check('CSS：v152 覆盖把黄标移到下半段（45% 高、top 55%）', /\.av-tick-seg \{ height: 45%; top: 55%; \}/.test(av));
check('CSS：不再用上半段伸出的旧样式', !/av-tick-seg[^}]*height: 130%/.test(av) && !/av-tick-seg[^}]*top: -15%/.test(av));
check('CSS：拆分点/多帧点样式未被误改', /\.av-tick-split \{ background: #6fdc8c; \}/.test(av) && /\.av-tick-multi \{ background: #b48cff; width: 5px; \}/.test(av));

/* ---------- 1b. 黄标间隔：考虑续接帧 ---------- */
check('JS：分段步进改为 per-overlap', /var step = Math\.max\(1, per - \(cfg\.overlap_frames \|\| 0\)\);/.test(av));
check('JS：循环按 step 递进（不再固定 per）', /for \(var fi = per; fi < totalF; fi \+= step\)/.test(av));
check('JS：仍从第一段末尾 per 开始（第一段完整 90 帧）', /for \(var fi = per;/.test(av));
check('JS：exportCfg 允许 overlap=0（旧逻辑会把 0 当缺省 15）', /overlap_frames: es\.overlap_frames != null && Number\(es\.overlap_frames\) >= 0 \? Number\(es\.overlap_frames\) : EXPORT_CFG_DEFAULT\.overlap_frames/.test(av));

/* 步进数学自证：90/15 → 90,165,240,315；90/0 → 90,180,270 */
function tickFrames(totalF, per, ov) {
    const step = Math.max(1, per - ov);
    const out = [];
    for (let fi = per; fi < totalF; fi += step) out.push(fi);
    return out;
}
check('数学：90+15 → 90/165/240/315/390', JSON.stringify(tickFrames(400, 90, 15)) === '[90,165,240,315,390]', JSON.stringify(tickFrames(400, 90, 15)));
check('数学：90+0 → 90/180/270/360', JSON.stringify(tickFrames(400, 90, 0)) === '[90,180,270,360]', JSON.stringify(tickFrames(400, 90, 0)));
check('数学：60+10 → 60/110/160/210/260/310/360', tickFrames(400, 60, 10).join(',') === '60,110,160,210,260,310,360');

/* ---------- 2. 属性面板：去「改名」按钮 ---------- */
check('UI：改名按钮已删除', !/var renB = el\('button', '', '改名'\)/.test(cg));
check('UI：名称输入 change/blur 即保存', /nameIn\.addEventListener\('change', applyName\)/.test(cg) && /nameIn\.addEventListener\('blur', applyName\)/.test(cg));
check('UI：重名时还原旧名而非弹等待', /已还原/.test(cg));
check('UI：保存链路仍走 CC.renameCard + saveData + 标题刷新', /window\.CC\.renameCard\(data, cardId, nm\)/.test(cg) && /window\.CCG\.saveData\(gid, data\)/.test(cg) && /⚙️ 属性 — ' \+ nm/.test(cg));
check('UI：完成/✕/遮罩关闭链路未变（closeProps 保存退出）', /dlg\.querySelector\('\[data-astok\]'\)\.addEventListener\('click', closeProps\)/.test(cg));

/* ---------- 缓存键 ---------- */
check('index.html：APP_VER ≥ v152', /__APP_VER = window\.__APP_VER \|\| 'v15[2-9]'/.test(ih) || /__APP_VER = window\.__APP_VER \|\| 'v1[6-9][0-9]'/.test(ih));
check('index.html：av-ui 缓存键 ≥ v152', /av-ui\.js\?v=(15[2-9]|1[6-9][0-9])/.test(ih));
check('index.html：cardgroups-ui 不再 v152', !ih.includes('cardgroups-ui.js?v=152'));

console.log('\nv152-ticks-name: ' + pass + '/' + (pass + fail) + ' === ' + (fail ? 'FAIL' : 'ALL PASS') + ' ===');
process.exit(fail ? 1 : 0);

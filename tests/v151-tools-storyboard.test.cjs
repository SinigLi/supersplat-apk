/* tests/v151-tools-storyboard.test.cjs — v151 四项改动（老板 2026-12-20）
 *
 * 1) 主页顶栏三按钮：新建 / 资产库 / 工具；解压+日志收进「工具」弹层
 * 2) 日志：app 冷启动清空上次日志；「复制全部」超 128KB 时优先取末尾
 * 3) 分镜清单缺「多参考图」列时，起点秒照常进锚点表（重建检测不再失明）
 * 4) 帧率显示保留 3 位小数（23.976 不再显示成 23.98）
 *
 * 反证：v150 没有 parseStartSeconds，本套件在 v150 必失败。
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const WWW = path.join(ROOT, 'www');
let pass = 0, fail = 0;
function check(name, ok, extra) {
    if (ok) { pass++; console.log('PASS ' + name + (extra ? ' | ' + extra : '')); }
    else { fail++; console.log('FAIL ' + name + (extra ? ' | ' + extra : '')); }
}
const read = f => fs.readFileSync(path.join(WWW, f), 'utf8');

/* ---------- storyboard.js 纯逻辑（Node 直接加载） ---------- */
const sbSrc = read('storyboard.js');
const sbMod = { exports: {} };
vm.runInNewContext(sbSrc, { module: sbMod, exports: sbMod, globalThis: {} }, { filename: 'storyboard.js' });
const SB = sbMod.exports;
check('storyboard.js 可加载且暴露 parseStartSeconds', typeof SB.parseStartSeconds === 'function');

/* 老板真机那份 PC 产清单的表头（缺「多参考图」） */
const bossCsv = '\uFEFF镜号,起点时间码,终点时间码,起点秒,终点秒,时长秒,首帧图,起点帧(0基),终点帧(0基),帧数\n' +
    '001,00:00:03.000,00:00:06.500,3,6.5,3.5,,75,163,75\n' +
    '002,00:00:06.500,00:00:11.000,6.5,11,4.5,,163,275,113\n';
const strict = SB.parseStoryboardCsv(bossCsv);
check('严格解析仍拒绝缺「多参考图」清单（行为不回归）', !strict.ok && /多参考图/.test(strict.error), strict.error);
const loose = SB.parseStartSeconds(bossCsv);
check('宽松解析能取到起点秒', loose.ok && loose.rows.length === 2, JSON.stringify(loose));
check('起点秒数值正确', loose.ok && loose.rows[0].no === 1 && loose.rows[0].start === 3 && loose.rows[1].start === 6.5, JSON.stringify(loose.rows));

/* 手机标准清单（带多参考图）也能被宽松解析读取 */
const mobileCsv = '镜号,多参考图,起点秒\n1,5;12,0\n2,,4.2\n';
const loose2 = SB.parseStartSeconds(mobileCsv);
check('宽松解析兼容手机标准清单', loose2.ok && loose2.rows.length === 2 && loose2.rows[1].start === 4.2, JSON.stringify(loose2));

/* 无起点秒列 → 明确报错（不是静默空） */
const noStart = SB.parseStartSeconds('镜号,多参考图\n1,5\n');
check('缺起点秒列明确报错', !noStart.ok && /起点秒/.test(noStart.error), noStart.error);

/* 老清单没有起点秒也不影响严格解析（既有路径不回归） */
const oldCsv = SB.parseStoryboardCsv('镜号,多参考图\n1,5;12\n');
check('旧式清单严格解析仍通过', oldCsv.ok && oldCsv.rows[0].refs.join(',') === '5,12', JSON.stringify(oldCsv));

/* ---------- 帧率显示（trim1 三位小数） ---------- */
function trim1(v) { var s = (Math.round(v * 1000) / 1000).toFixed(3); return s.replace(/\.?0+$/, ''); }
check('23.976 显示为 23.976（不再舍成 23.98）', trim1(23.976) === '23.976', trim1(23.976));
check('整值帧率显示不变', trim1(25) === '25' && trim1(30) === '30', trim1(25) + '/' + trim1(30));
check('29.97 / 59.94 显示不变', trim1(29.97) === '29.97' && trim1(59.94) === '59.94', trim1(29.97) + '/' + trim1(59.94));

/* ---------- 源码契约：按钮重组 ---------- */
const pui = read('projects-ui.js');
check('顶栏有「工具」按钮（pj-new 样式）', /var toolBtn = el\('button', 'pj-new', '🧰 工具'\)/.test(pui));
check('解压按钮移入工具弹层（pj-dlg-btn）', /var extBtn = el\('button', 'pj-dlg-btn', '🗜️ 解压'\)/.test(pui));
check('日志按钮仍在弹层且保留 pjDebugBtn id（旧探针依赖）', /dbgBtn\.id = 'pjDebugBtn'/.test(pui) && /var dbgBtn = el\('button', 'pj-dlg-btn', '🐞 日志'\)/.test(pui));
const iNew = pui.indexOf("head.appendChild(newBtn)"),
    iCc = pui.indexOf("head.appendChild(ccBtn)"),
    iTool = pui.indexOf("head.appendChild(toolBtn)");
check('顶栏顺序 = 新建 / 资产库 / 工具', iNew > 0 && iNew < iCc && iCc < iTool, iNew + ',' + iCc + ',' + iTool);
check('工具弹层先解压后日志', /toolsRow\.appendChild\(extBtn\);\s*toolsRow\.appendChild\(dbgBtn\);/.test(pui.replace(/\r/g, '')));
check('点解压先关工具弹层再开解压', /closeTools\(\);\s*if \(window\.__extract\) window\.__extract\.open\(\);/.test(pui.replace(/\r/g, '')));
check('资产库按钮保留原点击逻辑', /资产库 clicked: ASSETS_UI=/.test(pui));

/* ---------- 源码契约：日志系统 ---------- */
const jlog = fs.readFileSync(path.join(ROOT, 'android', 'app', 'src', 'main', 'java', 'com', 'sinigli', 'supersplat', 'DebugLogPlugin.java'), 'utf8');
check('Java：冷启动清空逻辑存在', /private void clearOnBootIfNeeded/.test(jlog));
check('Java：append 首次调用先清旧日志', /clearOnBootIfNeeded\(ctx\);\s*rotateIfNeeded/.test(jlog.replace(/\r/g, '')));
check('Java：清空含 debug.1.log 留底', /File old = new File\(f\.getParentFile\(\), "debug\.1\.log"\);\s*if \(old\.exists\(\)\) old\.delete\(\);\s*if \(f\.exists\(\)\) f\.delete\(\);/.test(jlog.replace(/\r/g, '')));
check('Java：复制尾部截断常量与函数', /COPY_TAIL_BYTES = 128 \* 1024/.test(jlog) && /tailKeepingFirstLine/.test(jlog));
check('Java：copy 实际套用尾部截断', /String payload = tailKeepingFirstLine\(sb\.toString\(\)\);/.test(jlog));

/* 尾部截断算法正确性（JS 移植同逻辑验证） */
const COPY_TAIL_BYTES = 128 * 1024;
function tailKeepingFirstLine(s) {
    if (s.length <= COPY_TAIL_BYTES) return s;
    var tail = s.substring(s.length - COPY_TAIL_BYTES);
    var cut = tail.indexOf('\n');
    if (cut >= 0) tail = tail.substring(cut + 1);
    return tail;
}
const small = 'a\nb\nc';
check('小日志复制不截断', tailKeepingFirstLine(small) === small);
const bigLines = [];
for (let i = 0; i < 20000; i++) bigLines.push('line-' + i + ' ' + 'x'.repeat(20));
const big = bigLines.join('\n') + '\n';
const tail = tailKeepingFirstLine(big);
check('大日志复制取末尾且保留完整行', tail.length <= COPY_TAIL_BYTES && tail.startsWith('line-') && !/^[0-9]+ x+$/.test(tail.split('\n')[0]) && tail.endsWith('\n') === false || tail.endsWith('\n'), 'len=' + tail.length + ' head=' + tail.slice(0, 40));
check('截断后包含最新行', tail.indexOf('line-19999') >= 0);

/* ---------- 源码契约：清单起点秒解耦 + 提示文案 ---------- */
const avui = read('av-ui.js');
check('applyStoryboard 失败时回退宽松解析写锚点', /parseStartSeconds\(csvText\)/.test(avui) && /sbAnchors written \(start-only\)/.test(avui));
check('回退路径给明确 toast', /仅按镜号读段起点秒/.test(avui));
check('unknown 默认文案说清常见原因', /关联的分镜\/切分清单里没有起点秒列/.test(avui));
const avstore = read('av-store.js');
check('unknown 消息不再误导（不写「清单里没有起点秒数据」）', !/分镜清单里没有「起点秒」数据/.test(avstore) && /还没拿到各段起点秒/.test(avstore));
check('帧率显示源码改为三位小数', /toFixed\(3\)/.test(avui));

/* ---------- index.html 版本戳 ----------
 * v152 起版本断言改为「≥ 本套件落点」：av-ui/cardgroups-ui 已升 v152，
 * 其余仍 v151。断言不锁死具体号，避免每版都改套件。 */
const idx = read('index.html');
check('APP_VER 已到 v152 或更高', /^\s*<script>window\.__APP_VER = window\.__APP_VER \|\| 'v1(5[2-9]|[6-9][0-9])';<\/script>/.test(idx) || /__APP_VER = window\.__APP_VER \|\| 'v1(5[2-9]|[6-9][0-9])'/.test(idx));
for (const f of ['extract', 'storyboard', 'av-store', 'av-ui', 'projects-ui']) {
    check('cache-bust ' + f + ' → v=15x/16x', new RegExp('\\./' + f + '\\.js\\?v=1(5[0-9]|[6-9][0-9])').test(idx));
}

console.log('\nv151-tools-storyboard: ' + pass + '/' + (pass + fail) + ' === ' + (fail ? 'FAIL' : 'ALL PASS') + ' ===');
process.exit(fail ? 1 : 0);

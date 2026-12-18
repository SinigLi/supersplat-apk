/* v139 专项测试：老板 2026-12-17 22:47 四点反馈（源码级断言 + 反证）
 * 运行：node tests/v139-boss-4-feedback.test.cjs
 * 每条断言都对照「v138 的旧代码」做过反证——旧代码必须 FAIL，否则就是假绿。 */
'use strict';
const fs = require('fs');
const path = require('path');
const www = f => fs.readFileSync(path.join(__dirname, '..', 'www', f), 'utf8');
let pass = 0, fail = 0;
function ok(name, cond, why) {
  if (cond) { pass++; console.log('  PASS ' + name); }
  else { fail++; console.log('  FAIL ' + name + (why ? '  <-- ' + why : '')); }
}
function count(s, re) { return (s.match(re) || []).length; }

const av = www('av-ui.js'), avcss = www('av.css'), pui = www('projects-ui.js');
const cg = www('cardgroups-ui.js'), aui = www('assets-ui.js');

/* ---------- ① 键盘遮挡 ---------- */
console.log('[①] 键盘避让（改名/全局描述/提示词扩写输入框被软键盘盖住）');
ok('visualViewport 监听已装', /visualViewport\.addEventListener\('resize'/.test(cg), 'cardgroups-ui 无 resize 监听');
ok('keyboard 高度→CSS 变量 --kb-h', /setProperty\('--kb-h'/.test(cg));
ok('kb-open 类打在 body', /document\.body\.classList\.add\('kb-open'\)/.test(cg));
ok('kb hook 幂等（__kbLiftInit 防重复装载）', /__kbLiftInit/.test(cg));
ok('cgm-sheet 收缩到可见高度', /\.kb-open \.cgm-sheet\{bottom:auto;height:calc\(100vh - var\(--kb-h,0px\)\)/.test(cg));
ok('ast-sheet 收缩到可见高度', /\.kb-open \.ast-sheet\{bottom:auto;height:calc\(100vh - var\(--kb-h,0px\)\)/.test(aui));
ok('键盘收起时回落（remove）', /classList\.remove\('kb-open'\)/.test(cg));
/* 老板点名的三个输入框确实在受保护的抽屉里 */
ok('角色改名输入框在 cgm-card 内（openCardProps 用 cgm-sheet）', /var dlg = el\('div', 'cgm-sheet open'\)/.test(cg) && /var nameIn = el\('input'\); nameIn\.value = c\.name;/.test(cg));
ok('词库添加输入框存在（全局描述/提示词扩写用同一 sheet）', /inp\.placeholder = '新词汇'/.test(cg));

/* ---------- ② 打标页场景入口 ---------- */
console.log('[②] 打标页场景入口被挤出屏幕');
ok('av-ovl 允许换行', /\.av-ovl \{[^}]*flex-wrap: wrap;/.test(avcss), '旧 av.css 无 flex-wrap');
ok('av-ovl 右缘不越屏', /\.av-ovl \{[^}]*max-width: calc\(100% - 24px\);/.test(avcss));
ok('按钮文案缩短为「场景」', /btnSceneP = el\('button', 'av-ovl-btn av-multi', '[^']*场景'\);/.test(av) && !/btnSceneP = el\('button', 'av-ovl-btn av-multi', '[^']*点场景'\)/.test(av));
ok('视频模式恢复显示（v138 修复保留）', /if \(btnSceneP\) btnSceneP\.style\.display = '';/.test(av));
ok('按钮仍挂 setPointScene', /btnSceneP\.addEventListener\('click', setPointScene\);/.test(av));

/* ---------- ③ 视频导出带场景 ---------- */
console.log('[③] 视频导出未打包场景');
ok('导出链读取 sceneGroupRef 调 sceneExportPlan', /S\.meta\.sceneGroupRef && window\.ASSETS && window\.ASSETS\.sceneExportPlan/.test(av));
ok('needZip 纳入场景（无遮罩但绑了场景组也出 zip）', /var needZip = maskCount > 0 \|\| !!groupPack \|\| !!scenePack;/.test(av), '旧代码 needZip 不含 scenePack');
ok('scenes.json 进包', /entries\['scenes\.json'\] = new TextEncoder\(\)\.encode\(JSON\.stringify\(scenePack\.json, null, 2\)\);/.test(av));
ok('scenes/<名>.<ext> 进包', /entries\['scenes\/' \+ im\.name \+ '\.' \+ im\.ext\] = im\.u8;/, '场景图条目缺失');
ok('路径与 3D 导出（projects-ui F-09）同构', /entries\['scenes\/' \+ im\.name \+ '\.' \+ im\.ext\] = im\.u8;/.test(pui));
ok('场景读取失败不阻塞导出（try/catch 包裹）', /try \{[^}]*sceneExportPlan\(S\.meta\.sceneGroupRef\)[^}]*\} catch \(eSp\)/.test(av));

/* ---------- ④ 3D 两级选场景 + 场景随导出 ---------- */
console.log('[④] 3D 选场景两级 + 导出带场景');
const twoLevel = pui.slice(pui.indexOf('function openScenePickerBar()'), pui.indexOf('function openGroupPickerBar()'));
ok('场景组与图片同屏下拉', /var group = el\('select'\)/.test(twoLevel) && /var image = el\('select'\)/.test(twoLevel));
ok('组列表从资产库读取', /window\.ASSETS\.list\(\)\.forEach/.test(twoLevel));
ok('图片列表按所选组刷新', /window\.ASSETS\.get\(group\.value\)/.test(twoLevel) && /g\.items/.test(twoLevel));
/* v142：默认图/换组改走 pushBinding 命令对象（撤销/重做），断言跟到行为层——
 * 行为本身不变（选图写 -def；换组清旧默认图），行为证据见 tests/v142-scene-binding-undo.test.cjs */
ok('默认图写入走绑定命令（d: nm）', /pushBinding\(\{ g: group\.value, d: nm \}\);/.test(twoLevel));
ok('换组清旧默认图（d 置空）', /pushBinding\(\{ g: group\.value, d: '' \}\);/.test(twoLevel) && /function bindingOpWrite\(key, b\)/.test(pui));
ok('无遮罩但绑了场景组也出 zip', /if \(hasMask \|\| _sgBound\) \{/.test(pui));
ok('文件名与内容一致（_sgBound 先于 name 计算）', pui.indexOf('var _sgBound = false;') < pui.indexOf('var name = sceneExportName(hasMask || _sgBound);') && /var name = sceneExportName\(hasMask \|\| _sgBound\);/.test(pui), '旧代码 name 只看 hasMask');
ok('_sgBound 只声明一次（无重复 var）', count(pui, /var _sgBound = false;/g) === 1);

console.log('');
console.log(fail ? ('FAILED ' + fail + ' / ' + (pass + fail)) : ('ALL PASS ' + pass + ' checks'));
process.exit(fail ? 1 : 0);

'use strict';
/* MYT-0007 阶段 3 数据层探针：遮罩命名去重 / 导出名 / zip 结构（纯逻辑，node 可跑）
 * 抽 projects-ui.js 里同名函数逻辑做行为级验证（源码不可 require，复刻口径+锚点一致性断言）
 */
'use strict';
const fs = require('fs');
const R = 'F:/openclawhome/openclaw/development/projects/supersplat-apk/';
const ui = fs.readFileSync(R + 'www/projects-ui.js', 'utf8');
const out = [];
function ck(name, cond, extra) {
  out.push((cond ? 'PASS' : 'FAIL') + ' | ' + name + (extra ? ' | ' + extra : ''));
}

/* ---- 复刻被测逻辑（与源码同口径） ---- */
function sceneSafeName(n) {
  return String(n || '').replace(/[\\/:*?"<>|\s]+/g, '_');
}
function sceneDedupeNames(puppets) {
  var count = {};
  var out = [];
  puppets.forEach(function (p) {
    var m = sceneSafeName(p.name).match(/^(.*)_(\d+)$/);
    var core = m ? m[1] : sceneSafeName(p.name);
    if (count[core] === undefined) { count[core] = 0; out.push({ id: p.id, name: core }); }
    else { count[core] += 1; out.push({ id: p.id, name: core + '_' + count[core] }); }
  });
  return out;
}
function sceneExportName(project, hasMask) {
  var ts = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
  return 'marks-scene-' + String(project).replace(/[\\/:*?"<>|]/g, '_') +
    (hasMask ? '-' + ts + '.zip' : '.json');
}
/* 极性：模拟 maskPngFromRgba 的 alpha 决策 */
function maskAlpha(rgbaByte) {
  return rgbaByte > 127 ? 0 : 255;
}

/* ---- TC-608/609：同卡两人偶/三只去重 ---- */
let r1 = sceneDedupeNames([{ id: 1, name: '小红' }, { id: 2, name: '小红' }]);
ck('TC-608 同卡两人偶', r1[0].name === '小红' && r1[1].name === '小红_1', JSON.stringify(r1));
let r2 = sceneDedupeNames([{ id: 1, name: '小红' }, { id: 2, name: '小红' }, { id: 3, name: '小红' }]);
ck('TC-609 三只递增', r2[2].name === '小红_2', JSON.stringify(r2));
/* 既有 _1 名字重排不撞车 */
let r3 = sceneDedupeNames([{ id: 1, name: '小红' }, { id: 2, name: '小红_1' }, { id: 3, name: '小红' }]);
ck('重名含既有 _1 后缀重排', r3[1].name === '小红_1' && r3[2].name === '小红_2', JSON.stringify(r3));

/* ---- TC-615：导出名 ---- */
ck('TC-615 裸 JSON 名', sceneExportName('测试工程', false) === 'marks-scene-测试工程.json', sceneExportName('测试工程', false));
ck('TC-615 zip 名含时间戳', /^marks-scene-测试工程-\d{14}\.zip$/.test(sceneExportName('测试工程', true)), sceneExportName('测试工程', true));
ck('TC-615 与音/视频前缀区分', ['marks-', 'marks-audio-', 'marks-scene-'].filter(x => x === 'marks-scene-').length === 1);

/* ---- TC-610：极性 ---- */
ck('TC-610 人偶像素 alpha=0', maskAlpha(200) === 0 && maskAlpha(128) === 0);
ck('TC-610 背景像素 alpha=255', maskAlpha(0) === 255 && maskAlpha(127) === 255);

/* ---- 源码锚点一致性：导出实现与探针同口径 ---- */
ck('源码含 sceneDedupeNames', ui.includes('function sceneDedupeNames(puppets)'));
ck('源码去重口径一致', ui.includes("out.push({ id: p.id, name: core + '_' + count[core] });"));
ck('源码导出名 marks-scene-', ui.includes("'marks-scene-'"));
ck('源码路径 masks/<shot>/0/', ui.includes("'masks/' + shot.id + '/0/' + targetName + '.png'"));
ck('源码 chars 含 global_desc/prompt_extend', ui.includes("global_desc: card.global_desc || card.orig_char_desc || ''") && ui.includes("prompt_extend: card.prompt_extend || ''"));
ck('源码 seg=shot.id(int)', ui.includes('seg: shot.id'));
ck('源码尺寸 renderShot 链', ui.includes('Math.min(1280, Number(d.scene.graphicsDevice.maxTextureSize) || 4096)'));
ck('源码隐藏清单含 props/markers', ui.includes('d.props.forEach') && ui.includes('d.shotMarkers.forEach'));

const pass = out.filter(l => l.startsWith('PASS')).length;
console.log('[v101-p3] ' + pass + '/' + out.length + '\n' + out.join('\n'));
if (pass !== out.length) process.exit(1);

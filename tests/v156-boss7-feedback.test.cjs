/* v156 回归：老板 12-25 21:22 七条反馈（静态断言，锁住关键实现点）
 * 1. 模型类型切换防回弹 + 摆放类型提示（dock charSel）
 * 2. 摆放首项「不绑定角色」；导出侧无卡人偶不过滤（参与遮罩导出）
 * 3. 缩放按钮弹 XYZ 面板（xwrap 捕获监听 + toggleScaleSheet）
 * 4. 描述面板 focusin/visualViewport 常驻避让（dock + img-ui 不再 once）
 * 5. 界面文本「全局描述」→「系统控制参数」（数据键 GROUP_GLOBAL 不动）
 * 6. 描述面板顶部改人偶名行（全工程查重）
 * 7. 机位按名称输出：导出目录 safeName + marks[].name；机位改名查重
 */
'use strict';
const path = require('path');
const fs = require('fs');
const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, 'www', f), 'utf8');
const html = fs.readFileSync(path.join(root, 'www', 'index.html'), 'utf8');

let pass = 0, fail = 0;
function ok(name, cond, extra) {
    if (cond) { pass++; console.log('  ✓ ' + name); }
    else { fail++; console.log('  ✗ ' + name + '  ' + JSON.stringify(extra || '')); }
}
const dock = read('dock.js');
const imgui = read('img-ui.js');
const pui = read('projects-ui.js');
const cui = read('cardgroups-ui.js');
const cfull = read('cardgroups-full.js');

console.log('[1] 模型类型切换（dock）');
ok('切换后提示摆放类型', /摆放类型已切换为「/.test(dock));
ok('加载中也提示类型名', /加载完摆放的就是它/.test(dock));
ok('回显防拽回：用户手选 3 秒内不覆盖', /__sdUserPick && \(Date\.now\(\) - charSel\.__sdUserPick < 3000\)/.test(dock));
ok('回显优先摆放类型', /ccid && info\.selectedCharId !== ccid\) \? ccid : info\.selectedCharId/.test(dock));
ok('信息行含摆放类型', /摆放类型：/.test(dock));

console.log('[2] 不绑定角色（dock + projects-ui）');
ok('选卡首项「不绑定角色」', /不绑定角色（摆放道具\/自由人偶）/.test(dock));
ok('首项回调 onPick(null)', /freeIt\.addEventListener\('click', function \(\) \{ sheet\.closeMe\(\); onPick\(null\); \}\)/.test(dock));
ok('无卡分支不进 pendingBinds', /no-card \(free\)/.test(dock));
ok('无卡人偶按类型自动去重命名', /free rename/.test(dock));
ok('导出不过滤无卡人偶', /var puppets = \(d\.puppets \|\| \[\]\)\.slice\(\);/.test(pui));
ok('导出日志标注含未绑卡', /含未绑卡/.test(pui));

console.log('[3] 缩放 XYZ 面板');
ok('捕获监听挂 bottom-toolbar-scale', /e\.target\.closest\('#bottom-toolbar-scale'\)/.test(dock));
ok('三轴输入 + 应用', /应用缩放/.test(dock));
ok('三轴统一按钮', /三轴统一（用 X 的值）/.test(dock));
ok('非法值拒绝（非正数）', /缩放值必须是正数/.test(dock));
ok('直接 setLocalScale', /ent\.setLocalScale\(nx, ny, nz\)/.test(dock));

console.log('[4] 描述面板避让输入法');
ok('dock：focusin 多重重试', /\[80, 250, 500, 900\]\.forEach\(function \(ms\) \{ setTimeout\(placeSdDesc, ms\); \}\);/.test(dock));
ok('dock：visualViewport 常驻监听+键盘检测', /visualViewport\.addEventListener\('resize', function \(\) \{/.test(dock) && /function isKeyboardUp\(\)/.test(dock) && !/placeSdDesc, \{ once/.test(dock));
ok('dock：键盘在线面板顶置', /if \(kbUp\) top = Math\.max\(8, \(vv \? vv\.offsetTop : 0\) \+ 8\);/.test(dock));
ok('dock：键盘在线面板收短 38vh', /kbUp \? '38vh' : '60vh'/.test(dock));
ok('img-ui：resize 不再 once', /visualViewport\.addEventListener\('resize', placeDesc\)/.test(imgui) && !/placeDesc, \{ once: true \}/.test(imgui));
ok('img-ui：scroll 也监听', /visualViewport\.addEventListener\('scroll', placeDesc\)/.test(imgui));

console.log('[5] 文本替换（界面显示，数据键不动）');
ok('dock 面板标题改系统控制参数', /mk\('系统控制参数', \(window\.CC && window\.CC\.GROUP_GLOBAL\) \|\| '全局描述', 'global_desc'\)/.test(dock));
ok('img-ui 面板标题改系统控制参数', /'系统控制参数（' \+ card\.name/.test(imgui));
ok('数据键 GROUP_GLOBAL 保持不变', /GROUP_GLOBAL = '全局描述';/.test(read('charcards.js')));
ok('「提示词扩写」不动', /GROUP_PROMPT = '提示词扩写';/.test(read('charcards.js')));
ok('导出合并人偶级描述（projects-ui，v162 工程前缀+localStorage）', /moyutai-scene-desc-free:' \+ \(window\.__sceneProjectName \|\| 'default'\) \+ ':' \+ targetName/.test(pui));
ok('改绑列表点不绑定角色=解绑（null 防护 + 名称恢复类型名）', /已解绑「' \+ old \+ '」→ 恢复为「' \+ nn \+ '」/.test(dock) && /本来就未绑定角色/.test(dock) && /function unbindPuppetName/.test(dock));
ok('描述面板 top 定位含 px 优先级修复（不再 NaNpx）', /panel\.style\.top = Math\.max\(8, Math\.min\(top, window\.innerHeight - Math\.min\(h, window\.innerHeight - 16\)\)\) \+ 'px';/.test(dock));
ok('解绑后名称按类型自动去重（freeTypeNameFor）', /function freeTypeNameFor\(d, pup\)/.test(dock) && /return base \+ ix;/.test(dock));

console.log('[6] 人偶改名行（dock 描述面板顶部）—— 修订：绑卡锁名，未绑卡才可改');
ok('绑卡人偶锁名提示（不可改）', /名称跟随角色卡（同名 _N 去重），不可改/.test(dock));
ok('未绑卡才渲染改名输入（v162 let nameInp，lock 提示在 nameInp 声明之后）', dock.indexOf('已绑定「') >= 0 && dock.indexOf('已绑定「') > dock.indexOf('let nameInp = null') && /nameInp = document\.createElement\('input'\)/.test(dock));
ok('改名行输入框存在（未绑卡分支）+ 改名按钮已去', /人偶名称（全工程不可重名）/.test(dock) && !/textContent = '改名'/.test(dock));
ok('重名拒绝', /重名：已有「/.test(dock));
ok('desc 入口放宽到未绑卡', /先点选一只人偶/.test(dock) && !/先点选一只已打标的人偶/.test(dock));
ok('未绑卡描述区同面板（词库下拉+自由输入，按工程+人偶名存 localStorage）', /const descFreeKey = \(nm\) => 'moyutai-scene-desc-free:' \+ \(window\.__sceneProjectName \|\| 'default'\) \+ ':' \+ \(nm \|\| ''\)/.test(dock) && /const sel = document\.createElement\('select'\);/.test(dock) && /const freeMode = !card;/.test(dock) && !/·未绑卡）/.test(dock));
ok('改名同步 entity.name + 事件 + 列表', /puppet\.entity\.name = nv;/.test(dock) && /window\.__renderPuppetList\) window\.__renderPuppetList\(\);/.test(dock));
ok('解绑文案不再提不参与遮罩导出', !/解绑（不参与遮罩导出）/.test(dock) && /解绑（不再绑定角色卡）/.test(dock));

console.log('[7] 机位按名称输出');
ok('机位改名入口查重', /已有机位「/.test(dock));
ok('导出目录用机位名 safe 化', /var shotDir = sceneSafeName\(shot\.name \|\| \('机位' \+ shot\.id\)\)/.test(pui));
ok('重名机位目录加 id 兜底', /shotDir = shotDir \+ '_' \+ shot\.id;/.test(pui));
ok('base 路径走 shotDir', /'base\/' \+ shotDir \+ '\/0\/base\.png'/.test(pui));
ok('masks 路径走 shotDir', /'masks\/' \+ shotDir \+ '\/0\/' \+ targetName \+ '\.png'/.test(pui));
ok('marks 节点带 name（旧 PC 按 seg 兼容）', /seg: shot\.id, type: 'scene', name: shot\.name/.test(pui));
ok('cEntry 带 type（人偶类型标记）', /cEntry = \{ name: targetName, mask: path, cardId: target\.cardId \|\| undefined, type: /.test(pui));
ok('type 用引擎 listCharacters 中文名', /d\.listCharacters \? d\.listCharacters\(\) : \[\]\)\.filter\(function \(c\) \{ return c\.id === target\.charId; \}\)/.test(pui));
ok('数字路径残留清零', !/base\/' \+ shot\.id|masks\/' \+ shot\.id/.test(pui));

console.log('[bump] 缓存键');
ok('APP_VER v162', /window\.__APP_VER \|\| 'v162'/.test(html));
ok('dock/projects-ui 缓存键 v162/162', ['./dock.js?v=162', './projects-ui.js?v=162'].every((k) => html.includes(k)) && html.includes('./img-ui.js?v=156'));
ok('v156 未漏 v155 文本', !/全局描述\/提示词扩写（随 Marks 导出）/.test(dock));

console.log('[v160] 老板 10:11/10:52 四条');
ok('v160 未绑卡也渲染词库下拉', /const sel = document\.createElement\('select'\);/.test(dock) && !/if \(!freeMode\) \{/.test(dock));
ok('v161 打开面板不回写 charSel（摆放类型不被拽成选中人偶类型）', !/charSel\.value = info0\.selectedCharId/.test(dock) && /if \(d\.info\(\)\.loaded\) \{/.test(dock));
ok('v160 人偶列表选中行滚动', /function scrollSelectedPuppetIntoView/.test(dock) && /scrollIntoView\(\{ block: 'center'/.test(dock));
ok('v160 头像选图同时写 imgFull', /c\.imgFull = rd\.result;/.test(cui));
ok('v160 CGFull 单卡删除', /del: function \(groupId, cardId\)/.test(cfull) && /CGFull\.del\(id, c\.id\)/.test(cui));
ok('v160 cardgroups 缓存键已升', html.includes('./cardgroups-ui.js?v=160') && html.includes('./cardgroups-full.js?v=160'));

console.log('[v162] 老板 12:32 导出目录字段 + 描述持久化 + 保存按钮');

ok('v162 marks[] 节点带 dir（目录名自描述）', /seg: shot\.id, type: 'scene', name: shot\.name \|\| \('机位' \+ shot\.id\), dir: shotDir \}/.test(pui));

ok('v162 描述存 localStorage（绑卡卡键）', /localStorage\.setItem\(descKey\(card\), JSON\.stringify\(clean\)\)/.test(dock));

ok('v162 未绑卡描述存 localStorage（工程前缀键）', /localStorage\.setItem\(k2, JSON\.stringify\(clean\)\)/.test(dock) && /localStorage\.removeItem\(kOld\)/.test(dock));

ok('v162 描述面板有保存按钮', /saveBtn\.textContent = '保存'/.test(dock) && /saveBtn\.addEventListener\('click'/.test(dock));

ok('v162 描述输入只改草稿，保存才落盘', /sel\.addEventListener\('change', function \(\) \{ inp\.value = sel\.value; \}\);/.test(dock) && /if \(sel\.value !== inp\.value\)/.test(dock));

ok('v162 保存同时改名并搬 key + 通知', /newName !== oldName \? '已保存（并改名「'/.test(dock) && /document\.dispatchEvent\(new CustomEvent\('director-state'/.test(dock));

ok('v162 导出读 localStorage 兜底 sessionStorage', /JSON\.parse\(localStorage\.getItem\(_fk\) \|\| sessionStorage\.getItem\(_fk\) \|\| '\{\}'\)/.test(pui) && /localStorage\.getItem\(kk\) \|\| sessionStorage\.getItem\(kk\)/.test(dock));

console.log('\nV156 ' + (fail === 0 ? 'PASS' : 'FAIL') + ' pass=' + pass + ' fail=' + fail);
process.exit(fail === 0 ? 0 : 1);

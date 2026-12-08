'use strict';
/* MYT-0007 阶段 2 探针：cardId 快照持久化（纯数据层，跑在 node，不开浏览器）
 * 直接构造 Sk 快照结构验证字段进出——引擎类不可导入（打包产物），
 * 改为对源码做结构断言 + 快照/恢复行为用正则锚点核对。
 */
'use strict';
const fs = require('fs');
const R = 'F:/openclawhome/openclaw/development/projects/supersplat-apk/';
const eng = fs.readFileSync(R + 'www/index.js', 'utf8');
const ui = fs.readFileSync(R + 'www/projects-ui.js', 'utf8');
const out = [];
function ck(name, cond, extra) {
  out.push((cond ? 'PASS' : 'FAIL') + ' | ' + name + (extra ? ' | ' + extra : ''));
}

/* TC-613 前置：快照条目带 cardId */
ck('snapshot 写 cardId', /puppets:this\.puppets\.map\(t=>\(\{name:t\.name,charId:t\.charId,cardId:t\.cardId,/.test(eng));
/* TC-606/605：恢复读 cardId */
ck('restore 读 cardId', /e\.cardId&&\(t\.cardId=e\.cardId\)/.test(eng));
/* TC-602：保存并入 sceneCharGroupRef */
ck('save 并入 sceneCharGroupRef', ui.includes("snap.sceneCharGroupRef = __cgRef;"));
/* TC-602：打开回填 */
ck('open 回填 sceneCharGroupRef', ui.includes("localStorage.setItem(__cgKey, state.sceneCharGroupRef)"));
/* 兼容：version 仍为 1（不破坏 restoreProject 判定） */
ck('version 不变=1', /return\{version:1,model:t\?\{name:t\.name\}:null,puppets:/.test(eng));
/* 缺省安全：无 sceneCharGroupRef 的旧 state 打开时清键不报错 */
ck('旧 state 清键分支', ui.includes("else localStorage.removeItem(__cgKey);"));

const pass = out.filter(l => l.startsWith('PASS')).length;
console.log('[v101-p2] ' + pass + '/' + out.length + '\n' + out.join('\n'));
if (pass !== out.length) process.exit(1);

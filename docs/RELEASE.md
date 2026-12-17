# 构建与发版手册

> 版本：v75（2026-11-19） · 适用：`supersplat-apk` + `../supersplat-main`
> 相关：`docs/HANDOVER.md`（交接与当前状态）· `docs/DIRECTOR.md`（导演台）· `docs/PROJECTS.md`（工程管理）· `docs/BACKLOG.md`（问题清单）

## 0. 两个仓库的分工

| 仓库 | 内容 | 是否需要 push |
|---|---|---|
| `supersplat-main` | SuperSplat 引擎 fork，导演台在 `src/director.ts` | **不需要**（无远端），提交仅作本地历史 |
| `supersplat-apk` | Capacitor 壳 + `www/` 产物 + 原生插件 | 需要，push 触发 CI |

> 两个仓库均在 `development/projects/` 下（2026-11-30 从 `fullstack_workspace/projects/` 迁入）。

**APK 构建用的是 `supersplat-apk` 里已提交的 `www/index.js`**，不是引擎仓库。所以改了引擎必须经过 §2 的「构建 + 同步」再提交 APK 仓库，否则 CI 打出来的还是旧引擎。

## 1. 环境

- Node ≥ 20.19.0（引擎 `package.json` 的 `engines` 限制）
- Android 侧由 CI 完成（Java 21 / temurin），本机不需要 Android SDK
- Windows 上跑本仓库脚本；PowerShell 引号会破坏内联 `node -e`，**复杂脚本写成 `.cjs` 文件再执行**
- git push 走代理 `http://127.0.0.1:7890`；凭据失效时用显式 URL（token 从 `githubapi.txt` 运行时读、不回显，见 `F:\openclawhome\openclaw\fullstack_workspace\temp\push-v29.ps1` 模板）

## 2. 改引擎后的同步（最容易出错的一步）

```bash
cd ../supersplat-main
npm run build                         # rollup，约 30–40s；TS 错误看输出（cullMode 等 d.ts 缺字段用 as any 断言）
node tools/ci/sync_dist.cjs           # 在 apk 仓库根执行：镜像 dist → www，覆盖层受保护
```

**不要手动 `cp`**：`sync_dist.cjs` 带覆盖层保护清单（`www/dock.js` / `dock.css` / `mobile.*` / `index.html` / `projects.*` / `fflate.js`），并输出引擎标记自检（`gizmo.drag` 等在 `index.js` 里是否 FOUND）。

同步后**必须确认 `www/index.js` 含新 API 标记**再提交（v31 教训：改了引擎忘同步 = CI 打出旧引擎的包）：

```bash
node -e "const t=require('fs').readFileSync('www/index.js','utf8');
['copySelectedToCursor','spawnBox','listSplats','setClipRange','resetViewport']
.forEach(m=>console.log(t.includes(m)?'ok '+m:'MISS '+m))"
```

## 3. 验证
### 3.1 headless 回归（提交前必跑）

```bash
cd development/projects/supersplat-apk   # 必须在仓库根执行，静态服务根 = cwd
node tests/director.mjs         # 期望 === 16/16 passed ===
node tests/v13.mjs              # 期望 === 15/15 passed ===
node tests/project.mjs          # 期望 === 27/27 passed ===（v29 内容寻址断言）
node tests/probe-empty-project.mjs   # 9/9
node tests/probe-v29-migrate.mjs     # 13/13（legacy zip 流式迁移）
node tests/probe-v30.mjs        # 24/24（方块/泼溅行/裁剪/复制/视口重置）
node tests/probe-v31.mjs        # 13/13（方块入下拉/纯图标/原生列表隐藏/滑轨）
node tests/probe-v69-webgl2.mjs # 11 项（WebGL2 桥，改引擎必跑）
node tests/probe-v71.mjs        # 4 项（v71 修复）
```

> v72~v75 的探针（probe-v72/73/74/75）当时跑在 `fullstack_workspace/temp/` 下，未入库；
> 对应验证结论见各版本行与 `docs/KNOWN-ISSUES.md` ISS-003。

脚本自起 `tools/dev/staticsrv.cjs` 与 headless Edge（WebGPU/ANGLE），端口各套件错开（4197–4200 / CDP 9257–9260）。跑完自动退出，约 30–60s/个。

**注意**：桌面 headless 走 IndexedDB，没有目录概念——原生分支（Capacitor 路径、appendFile/父目录）的改动桌面测不出，必须真机验一轮。

### 3.2 构建链自检

```bash
node tools/ci/ci-poll.cjs <sha> [timeoutSec]     # 等 CI，输出 run=... status / CI: success
```

## 4. 发版流水线（省钱模式：后台一条龙）

推送后「等 CI → 下 artifact → 解包 → verify → 打 zip → 发飞书」整链写成
`F:\openclawhome\openclaw\fullstack_workspace\temp\deliver-v29\run.cjs`（改 APKBASE/文案即复用），WMI 启动：

```powershell
Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{
  CommandLine = 'cmd /c cd /d "F:\openclawhome\openclaw\fullstack_workspace" && node "temp\deliver-v29\run.cjs" <sha>'
}
```

流水线步骤（每步写日志 `temp/deliver-v29/run.log`，失败自动发飞书告警）：

1. 等 CI（最长 40 分钟，20s 轮询 GitHub API，token 运行时读 `githubapi.txt`）
2. `dl_artifact.mjs` 分片下载（**先清残留 `.parts/`**；下载输出路径必须在已存在的目录，ENOENT 教训 ×2）
3. `unpack_apk.cjs` 取出真 APK
4. `verify_v14.cjs` + 版本标记核验：
   - v29：`projects.js` 含 `migrateLegacyProject`
   - v30：`index.js` 含 5 个引擎 API
   - v31：`dock.js` 含 4 个 UI 标记（`__box` / `sd-clip-slider` / 原生列表隐藏 / `sd-mv-btn`）
   - **缺任何标记直接拒发**（v30 发错包事故的制度化修复：当时发送路径没跟着 APKBASE 改，把旧包重发了一遍）
5. `tar -a -cf media/supersplat-vXX.zip` 外层 zip（飞书拒收 .apk）
6. `python tools/feishu_send.py --file … --text …`（发送 + 文案；30MB 自动 7z/分卷）

发完后读日志确认 `msg=om_...` 回执即完成。

## 5. 版本历史（v29+）

| 版本 | 内容 |
|---|---|
| v29 | #2 根治：内容寻址存储（project.json + files/<sha1>）、去重、零 base64 读写、旧工程流式迁移 |
| v29b | 真机 `Missing parent directory` 修复：appendFile 带 recursive、迁移先建档 |
| v30 | 全局等待进度条；#1 新建重置视口；#3 移动模型分组+复制到游标；#4 泼溅行统一+直接删除；#5 手动裁剪；#6 方块（独立按钮版） |
| v31 | 老板真机反馈四条：方块入角色下拉、两钮纯图标+组名改「移动」、场景页隐藏 SS 原生泼溅列表（REMOVE SPLAT 弹窗根因）、双头滑轨（对数映射） |
| v44~v44f | P1 原生解压：ZIP/7z/分卷（`.7z.001~NNN` 自然序拼接），流式写盘+进度+路径穿越防护；输出 `Download/摸鱼台/<同名>/`。修七处：commons-compress 1.26.2 API、`@ActivityCallback` 迁移（Capacitor 7 不再触发旧 `handleOnActivityResult`）、多 DEX 门禁、分卷断号预检、`org.tukaani:xz` 缺失导致的 `NoClassDefFoundError` |
| v45~v45x | **P2 三模式工程框架 + 视频/音频工作台**：新建工程三选一（`model`/`video`/`audio`）；AV 工程只持久化 SAF `folderUri` + 文件清单 + `marks.json`，不复制媒体；内嵌只读 HTTP Range 服务（仅绑 `127.0.0.1` 随机端口）；分割点/并入前段/多帧参考、半帧吸附、帧量化、rVFC fps 估算+手调；导出 `moyutai.marks.v3` 按段号降序 |
| v46 / v46c | 音频时频图（`av-viz.js`：dB 包络/气口检测/magma 语谱/对数频轴）；音频播放改走 WebAudio（`<video>` 对 WAV 直接 `MEDIA_ERR_SRC_NOT_SUPPORTED`）；v46c 语谱与时间轴对齐（统一 `EDGE=26px`，误差 1px）+ 去重模糊底板 + 音频模式深色文字 |
| v47 | **定位修复**：`serveRange` 用 `InputStream.skip()` 定位，provider 给管道流时退化为「读掉 N 字节」，成本 O(偏移)。改 `ParcelFileDescriptor` + `Os.lseek` + `AutoCloseInputStream`：439MB 处 391.2ms → 1.8ms（后半段约 220×）。新增 `SEEK-SLOW`/`SEEK-SUM`/`MEDIA-STATS` 诊断 |
| v48 | 缩略图捕获视频声明 `crossOrigin='anonymous'`（跨源 canvas 污染 → `toDataURL` 抛 `SecurityError` 被吞成 `canvas err`） |
| **v48c** | **ISS-001 关闭**：缩略图三个 JS 缺陷叠加（开关被 `thumbsRev='p1'` 永久关死；`thumbFlush()` 每次列表重建清空解码队列；`thumbApply` 的 `isConnected` 早退误杀缓存命中）。另修 seek 锁死（`_seeking` 只靠 `seeked` 解锁 → 改用 `videoEl.seeking` + 1500ms 看门狗 + 重追上限 2）、同片段不重载、`renderList` 签名短路。probe-v45 48/48、v44 16/16，真机确认 |

| v48d | 视图导航双模式：`navMode` 默认 `game`，缩放走 `exp(-amount × rate)` 且上下限按场景缩放（D_fit 的 0.02/8 倍）；`model` 保留原几何缩放与绝对上下限。配套 `clampDistance`、`dFit`、`suggestedStep`（1-2-5 吸附）、`camera.navMetrics`；dock 视口面板加模式切换 + 自适应步进 + 重置，偏好存 localStorage |
| v48e | 修正 v48d 的两个缺陷：`gameZoomRate` 0.35→0.8（原值与建模模式只差 10%，真机无法分辨）；`setPointerCapture` 包 `safeCapture()`（抛错会中断 `pointerdown`，导致触点记录不了、双指彻底失效）。游戏 0.20 倍/捏合 vs 建模 0.445 |
| v49 | **图片模式（第四工程模式）**：新建工程四选一（`model`/`video`/`audio`/**`image`**）；工作台双层 canvas（图片层只在视图变换重绘、蒙版层只在笔画变化重绘）；涂抹/多边形/橡皮/撤销/重做/反选；笔画以路径数组持久化（`moyutai.imgmask.v1`，每笔一存），图片按内容寻址入 `files/<sha1>.<ext>`；导出按原图尺寸合成 PNG（挖除区 alpha=0）走 `SaveImagePlugin.share`，与 3D 机位同链路，**零新原生插件**。新增 `www/img-store.js` + `www/img-ui.js`，`av-store.js` 不动（其 mode 校验严格，塞 image 会搅动已稳定链路） |
| **v49b** | 图片模式真机三条反馈定稿：① 顶栏避让系统状态栏（`MediaServer.getSafeArea` 物理 px ÷ dpr、超 48 视为旋转脏值归零、延迟重读 + resize/orientationchange 自愈、内联 padding；**必须 `box-sizing:border-box`**，否则 `height` 与 `padding-top` 相加实测 100px）；② 多边形由「逐点点击 + 双击结束」改为**套索**（拖动画一圈、松手自动闭合，拖动中不入撤销栈）；③ 涂抹深浅不一**不是厚度控制而是渲染缺陷**——蒙版每笔 `rgba(...,.82)` 叠加，同处涂 N 遍 = `1-(1-.82)^N`，改为每笔 `alpha=1` + 整层 CSS `opacity:.82`。另修门禁脚本误报：`accept` 缺席检查的正则把解释该约束的注释也匹配了，改结构性断言。探针 21/21 |
| v49c | 图片模式返回按钮失效修复 | 返回前 | `open()` 内联写死 `display:flex`，`back()` 只删 `.open` 类 → 内联样式仍生效、图片页继续盖在列表上，表现为「点返回没反应」；补 `page.style.display = 'none'`（`open()` 失败兜底同补，否则用户被留在半死页面且无返回入口）。探针加 4 条往返断言并把运行时异常计入失败，顺带修掉 `applySafeArea` 延迟重读的 `TypeError`（插件存在性只在入口查一次，定时器回调空手敲门）。`av-ui.js` 无此问题（一直有这行）|
| v49d | 恢复图片模式 mode 契约（v49c 交付时门禁报警） | 提交后 | 整理代码时删除了 `upsertProject`，连带删掉了 `img-store` 里唯一的 mode 校验；`loadMeta` 读侧仍过滤但 `saveMeta` 写侧失守，坏 meta 会变成永远读不出的死数据。校验移到写侧：`saveMeta` 拒收 `mode!=='image'`，`img-ui` 的 `saveStrokes` 兜一层（笔画已落盘不因 meta 契约中断）。门禁断言改为读/写双向检查。另：交付脚本路径替换失误（`temp/` 拼出 `temp/tools/ci/`）导致第二次失败，从断点续做 zip+飞书，未重跑 CI |
| v50 | 982c28b | 图片模式大版本：遮罩分层(moyutai.imgmask.v2，含 v1 自动迁移)、换图确认弹窗、分享双模式(默认 PNG/分层 ZIP，隐藏层不导出)、工具栏四边拖拽停靠+左侧撤销条。坑：String.fromCharCode.apply 超 64KB 参数上限炸大 zip → 分块 base64；setupDockDrag 定义未调用 → 拖拽全失效，探针抓出。 |
| v50b | 061dec5 | 真机反馈修复：图层整行可点激活（原只有名字可点）+ 激活高亮加强；保存改手动（编辑标脏、标题●、返回三选确认）。 |
| v50c | (本次) | 两侧工具组 ⠿ 把手拖拽吸附（右 dock 四边 + 左撤销条四边独立持久化）、左条纵向滚动。 |
| v51 | 分镜清单适配：视频工程关联「分镜清单.csv」（镜号/多参考图），镜号 1..N 连续且数量与视频一致时自动打多参点（CSV 0-based → 显示 1-based）；首次单文件授权持久化，之后全自动；不匹配/缺文件完全跳过。新文件 www/storyboard.js（纯逻辑+27单测）+ MediaServerPlugin.pickCsv/readText。 |
| v51b | 真机反馈：GBK/UTF-8 CSV 编码兼容（BOM 探测→严格 UTF-8→GBK→Latin-1 回退，返回 charset/byte 元数据）；诊断暂走既有 DebugLog |
| v51c | 真机日志定位：自动弹文件选择器被取消 4 次导致从没关联上 CSV。改为手动「📋」按钮关联/换绑 + 打开工程无关联时一次性引导提示；砍掉独立 sb-diag 存储与剪贴板手势，统一走 DebugLog |
| v51d | 多参点不显示根因：storyboard 匹配用数字 seq，UI 严格等值比较字符串 label → 全部失配。applyStoryboard 做 seg→label 归一 + 左列表补「▦ 多帧点」徽标 |
| v52 | 工程列表文件夹式分组：嵌套分组（registry.groups）、面包屑、500ms 长按/右键多选、底部「新建分组/移动到分组」、层级移动校验。新文件 www/groups.js（纯逻辑+27单测） |
| v52b | 真机反馈两 bug 同根因：upsertProject/removeProject 重建 registry 丢 groups 字段 → 分组消失/新工程落根目录；改为全字段保留+新工程落当前分组。分组卡 🗑 三选删除（仅解除分组/完整删除/取消），groups.js 补 dissolve/deleteGroupDeep |
| v52c | 多选体验：长按自动选中 + 卡片左侧 ☐/☑ 复选框引导；空文件夹底部条漂浮根因 = emptyEl 在 DOM 排 gbar 之后被 flex:1 顶起 → 移到 gbar 之前 |
| v53 | 角色打标全链：视频页 🎭 角色卡对话框（工程独立卡库 moyutai.charcards.v1，JSON 导入导出）；⚑ 打标按钮四分支目标帧解析（分割点>多帧点>段首帧，并入前段 toast 拒绝）；复用图片编辑页打标模式（帧截图底图、一角色一层、双描述、顶部确认/取消）；笔画存 av-tagmask-*（imgmask.v2 结构），确认入 marks(char_ref)；导出时栅格化（抽帧→白区透底 PNG→sha1 落 files/）→ 有遮罩 fflate zip（marks.json + masks/<target>/<frame>_<cardId>.png），无遮罩裸 JSON 不变（v3 字节级兼容）。新文件 www/charcards.js（32 单测）+ tests/export-chars（23 测）+ probe-v53 m3/m4/m5（33/31/17） |
| v53b | 真机五条反馈：视频页顶部 🎭 角色卡 chip；打标模式专用顶栏（普通图片编辑受 tagMode 保护）；修当前帧白屏（baseCv/maskCv 同步尺寸+帧画布 blit）；img-ui/av-ui 接入 DebugLog。CI 三连 504 后 Gradle 换腾讯镜像源 |
| v53c | 真机 debug_18 三连：抽帧失败日志引用错变量（`e is not defined`）、tagbar 输入框声明缺失（`tagOrigIn`）、`renderPos()` innerHTML 清空吞掉角色 chip → 失败日志移入 catch + 模块级声明 + `mkCharChip()` 工厂重挂 |
| v53d | 打标底栏重设计：角色改 select 下拉；grp 圆角按钮两行；取消打标清描述+层笔画；tagbar/row/select CSS 注入 `IMG_CSS`（此前裸横排溢出） |
| v53e~v53m | 打标工具条收敛为右上停靠 dock（与左右工具条同视觉、⠿ 拖拽吸附、安全区适配）；确认/取消移入停靠栏、顶部横条隐藏；「隐藏打标」同步图层眼睛；层面板打标态只读 |
| v53t~v53z | 保存/恢复链路骨架日志期：`tag: save/load/redraw` 三段日志（key/layers/strokes/visible/canvas）；debug_18/19 实锤「数据有、画面无」与「最后一笔未落盘」两类根因 |
| v54 | **最后一笔丢失修复**（debug_19：strokes=2 从未落盘）：tagMode 下 applyAndPush 即画即存 `saveTagStrokes()` + finishTag 确认前强制落盘，双保险 |
| v55/v55b | 恢复对齐第一个遮罩层（activeId+下拉）；全部停用确认=移除该点位 char_ref（角标消失、分镜打点保留、双 key 草稿清除） |
| v55c | 下拉/层高亮同步终修：根因 = openTagMode 收尾「默认激活第一个启用角色」无条件覆盖恢复态 + switchTagLayer 从不回写下拉。改为**单一事实源 activeId**：切层统一回写下拉，收尾仅无恢复层时才默认激活。老板 00:21 真机确认 |
| v56 | 角色打标遮罩导出极性修复第一版（黑底+抠洞，未生效一半） |
| v56b | 极性修复完成：离屏白形+单次 destination-out 抠洞（老板 01:40 包实锤） |
| v57 | 导出时旧遮罩自动重打（草稿层存在才重打，防黑图）；导出恢复带 zip |
| v57c | 空笔画层不导出遮罩（防纯黑图混入 zip） |
| v58 | 全局角色卡库+工程引用切换（缺角色警告）；遮罩导出 masks/段/帧号/角色名.png |
| v58b | 切换弹层乱码标签修复 |
| v59 | 角色卡系统 v2（原型 r3 实装）：descGroups 词库两段式分组、头像图片、zip 导入导出（chars/ 文件夹）、开始页/视频页统一移动端 sheet UI；打标描述下拉读词库分组；旧 v1 只读迁移不反向兼容 |
| v59i | 诊断日志全链：开始页角色卡按钮 + cardgroups-ui 全流程（`[pj]`/`[cg]` 走 Capacitor DebugLog），补 JS error / unhandledrejection 捕获（debug_xx 无日志时的定位手段） |
| v59j | 旧 WebView 丢 `inset:0` 简写（Chrome 87+ 语法），cgm-sheet 计算成隐形 → 全部展开为 `top/right/bottom/left`，mask 同步，z-index 120→2000；av-ui / img-ui 同批处理 |
| v59k | 「🖼 导入图片文件夹」批量建卡组；角色库默认空；视频页 🎭 改为纯组选择器（无引用时先选组再开对话框） |
| v59kb | 真机 `No content provider: primary:0/...`：readBytes 改为原生 `docUriForId(tree, docId)` 构造（字符串往返会退化成 docId）；组名取路径末段；cache 提到 v60 |
| v59kb2 | 删组后同名重建误报「角色已存在」：registry 幽灵项自愈 |
| v60b | 三条 UX：默认词库分组固定置顶、导出走原生分享面板、打标顶栏重做 |
| v60c | 原始角色图贯穿导出（`chars_full/` 一并进 ZIP，扩展名按 mime 嗅探）；打标栏停靠化 |
| v60d | **原图迁 IndexedDB**（`moyutai-cg-full` / store `cards` / 键 `groupId::cardId`），localStorage 只留 256 头像——debug_23 的 `QuotaExceededError` 根因是 11 张全尺寸 base64 塞爆 5MB 配额 |
| v60e | 两条打标栏半屏外 / 纵向叠在一起：`.img-dock` 基础 CSS 泄漏进两条 bar |
| v60f | 打标遮罩层可删到 0 层；确认时 0 层 = 清掉该帧角色打标（char_ref 移除，分镜打点保留） |
| v60g | 层面板删除入口收敛：保留顶栏垃圾桶，去掉行内 ✕ |
| v60h | 打标绘制只认「有活动遮罩层」；旧的 per-card enabled 门禁彻底移除（状态唯一事实源 = layers + activeId） |
| v60i | 无遮罩的角色层也把名字 + 描述写进 marks.json（char_ref 保留、mask 缺省） |
| v60j | 首轮打标导出丢遮罩：草稿 key 不匹配（`seg_frame` vs `char_ref.id`） |
| v61a | 视频导出打包引用卡组（复用 `CC.exportPlan`）：marks zip 内附 charcards.json + chars/ + chars_full/ |
| v61b | 统一进度浮层 `www/progress.js`（`window.Prog`：固定深色遮罩 + 渐变条 + 百分比 + 文案，show/set/done/hide），接入图片文件夹导入、卡组 ZIP 导出/导入、视频导出；失败与取消路径都要 hide。卡组图片回查改为 `_lookupImg`（原路径 / 去 chars\_full 前缀 / basename 三档） |
| v61c | 卡组导入必须可靠接受 ZIP：无后缀 ZIP 按 PK 魔数判定、charcards.json 允许在子目录、ArrayBuffer 走 TextDecoder（BOM 剥离）、`accept=*/*` 防 Android SAF 过滤掉 ZIP、明确拒绝 marks JSON |
| v61d | 导出 charcards.json 内嵌头像 `img`，单独拿这份 JSON 导入也有图（原图当时仍只有路径引用） |
| v61e | 再把原图 `imgFull` 也内嵌（当时带 2.5MB 上限，v61f 已删） |
| **v61f** | **「只导 JSON 原图不回来」真因**：导入借图只读 `CCG.list()`，而它返回的是 localStorage 精简副本——原图早在 `CCG.saveData()` 里被 `CGFull.stripFull()` 剥进 IndexedDB，所以永远借不到（日志 `borrowed avatars=11` 但原图 0 张，新组只有头像，再导出自然没有 chars_full）。改为逐组 `await CGFull.all(gid)` 借 img + imgFull（日志 `borrowed avatars=N originals=M`）；`applyImport` 返回 Promise，两处调用都等借用完成才落盘；删除 2.5MB 上限，`exportPlan` 一律内嵌原图；`exportGroup` 抽出 `mergeFulls` 合并 IDB 原图并打印 json 字节数 / inlineFull / images |
| **v62** | **视频导出 92% 闪退**（debug_28：只有一行 toast，无 JS 异常）：不是代码抛错而是 **WebView 渲染进程被 OOM 杀掉**。三重内存放大：① `exportPlan` 内嵌 base64 原图，而视频 ZIP 本就带 `chars_full/` 二进制 → 同一份原图在内存里三份；② `captureTagFrame` 每条 char_ref 新建 4K `<video>`（20 条 = 20 个解码实例 + 每帧 33MB canvas）；③ canvas 不释放、轮次间不让 GC。修法：`exportPlan(f, opts)` 加 `opts.inline`（卡组库导出仍内嵌，视频导出传 `{inline:false}` 只写路径）；抽帧改单例解码器 + 串行队列，遮罩处理完立刻释放；`releaseCanvas` 逐张归零 + `yieldToGC`；b64 改分块。日志：全链路 `mark()` 带耗时与 JS 堆，zip 前打印最大 5 个条目，关键日志 `dlogAw` 等待落盘（闪退也留痕） |
| **v63** | **导出包超限自动分卷**（原阈值 30MB，v64 已上调）：视频打标包带原图后可达 40MB，当时飞书单文件上限 30MB。规则与发版脚本一致——>30MB 按 25MB 一卷切开（留 5MB 余量），≤30MB 沿用原 shareFile。新增 `www/shareout.js`（`window.ShareOut.send`）：切卷用 `subarray`（不复制整块），逐卷 3MB 分片写 `CacheDirectory/shared/`，再 `SaveImage.sharePaths` 一次多选分享（`ACTION_SEND_MULTIPLE`，不逐卷弹面板）；卷名 `<原名>.001/.002`，与解压中心 `stripVolume` 规则一致，丢进「🪓 解压」即可拼回。坑：`putExtra(EXTRA_STREAM, ArrayList<Uri>)` 会匹配 Serializable 重载导致运行时失败，必须 `putParcelableArrayListExtra`；`String.join` 是 API 26+（minSdk 23） |
| **v64** | **分卷阈值随上游上调到 500MB / 450MB**（老板 2026-11-13 把 OpenClaw 侧单文件上限从 30MB 改成 500MB）：`ShareOut` 的 `LIMIT` 500MB、`VOL` 450MB（留 50MB 余量）。新增判据 `canSplit()`——必须同时有 `Filesystem`（能写 Cache）和 `SaveImage.sharePaths`（能一次多选分享）才分卷；否则**不切，整包单发**（`mode: single-oversize`）并提示「超过传输端上限，可能发送失败」。删掉了 v63 的「无 sharePaths 时逐卷 shareFile」兜底：拼不回来的碎片比一个完整的超限文件更糟。UI 文案改为按 `volumeSize()` 实测卷大小拼。缓存号 v77→v78。探针：`tests/probe-v64.cjs` 50 项（含 canSplit 三态与字节级拼回）、`probe-v63.cjs` 37 项同步修断言 |
| **v65** | **启动诊断层**（老板华为 M6 报「SuperSplat 启动失败」，老设备没有控制台也看不到导出按钮）：新增 `www/boot-diag.js`，作为 `<body>` 第一个脚本，纯 ES5（零 const/let/箭头/模板串 —— 诊断层自己不能因语法崩）。抢 `console.log/info/warn/error/debug` + `error`（含资源加载失败）+ `unhandledrejection`；体检 WebGL2/WebGL1（UNMASKED_RENDERER、VERSION、MAX_TEXTURE_SIZE、EXT_color_buffer_float）、`navigator.gpu.requestAdapter`（5s 超时，**用独立 canvas，绝不碰引擎那个** —— 引擎先 `getContext("webgpu")` 会锁死它）、`structuredClone`、localStorage、indexedDB、UA。`#startup-error` 出现（MutationObserver + 轮询兜底）或启动 20s 内 `window.onerror` 时自动弹面板：「📋 复制全部」（clipboard → execCommand → 面板内 textarea 全选三级降级）、「🔄 重测」、「💾 存文件」（DebugLog SAF）、「✕」。面板挂 `document.documentElement`（挂 body 会被引擎的 `body.replaceChildren` 一起抹掉）。`?diag=1` 强制显示，`window.__diag.text()` 编程取全文。`capacitor.config.json` 显式开 `android.webContentsDebuggingEnabled`。探针 `tests/probe-v65.cjs` 33 项（静态 20 + CDP 真实 DOM 13）|
| **v66** | **三维能力闸门 + 无 3D 时 App 照常可用**（M6 真机日志定位：WebGL2 正常、`structuredClone` 有、但 `requestAdapter()` → null；编辑器 `deviceTypes:['webgpu']` 退到 WebGL 设备后，`StorageBuffer` 构造撞 `createBufferImpl is not a function`（**WebGL 设备根本没实现该方法，只有 webgpu device 有**），异常冒到 bundle 末尾 catch 的 `body.replaceChildren(#startup-error)`，把整个 App 抹成一行字 —— 图片/视频/音频明明不依赖引擎也一起没了）。修法：① `www/engine-gate.js` 启动前探测 `requestAdapter()` + `requestDevice()`（6s 超时乐观放行），拿不到就**不加载引擎**；`index.js` 从静态 `<script type=module>` 改成闸门内 `import()`。② `boot-diag.js` 拦下 `body.replaceChildren(#startup-error)` 这一次调用，保住已有 DOM，置 `window.__NO_3D`。③ `projects-ui.js`：`no3d()`/`no3dReason()` 判定；新建对话框加提示条 + 3D 模式按钮置灰；提交 3D 工程时在门口拒绝；打开 3D 工程快速失败（读 registry.mode）；首页顶栏「⚠ 本机显卡未提供 WebGPU 适配器（图片 / 视频 / 音频照常可用）」徒标 + 3D 卡片置灰（`data-mode`）。④ `projects.css` 补 `pj-card-off` / `pj-mode-off`。缓存号 projects-ui v78→v79、projects.css→v79。探针 `tests/probe-v66.cjs` 60 项（三场景：WebGPU 正常 / adapter null / 无 navigator.gpu），无 3D 场景实测图片工程可建可开、视频工程可建可开、解压中心与角色卡库模块均在 |
| **v67** | **3D 只读查看器（方案 B）+ spz 支持**（老板要求：3D 场景不只有泼溅，还有 glb 模型）。路线取自此前的公开站点调研：superspl.at/editor 会因为 `requestAdapter()===null` 切到 legacy `/editor-v2`（SuperSplat 2.32.5 / Engine 2.21.4）——说明「没有 WebGPU 也能看 3D」是有先例的，只是要用 **PlayCanvas 内置 legacy gsplat 组件**（有完整 WebGL 分支：`device.isWebGPU` 时用 StorageBuffer，否则用 orderTexture + GSplatSorter worker），而不是 v3 的自研 `ProjectedSplatRenderer`。新增：① `www/viewer.html` + `www/viewer3d.js` + `www/viewer3d.css`：独立只读页面，不加载 `index.js` / `engine-gate.js`，只 `import './pc.min.mjs'`（PlayCanvas 2.23.0 预构建 ESM，2.55MB，无外部依赖）并 `deviceTypes: []` 强制 WebGL2。② 场景：泼溅（`.ply` / `.sog` / `.spz`）+ 道具 GLB（container 组件，按 `props[].file` 字节载入）+ 人偶（按 `charId` 从内置 5 个角色表复活，套用存档 pos/rot/scale，`anim.speed=0` 定格在默认 clip 第一帧，与导演台 `defaultClipIndex` 一致，避免 T-pose）。③ `.spz`：PlayCanvas 无 spz parser，改用包内已有的官方 spz wasm（`spz-DEYRea_v-BKWZnoXF.js`）解出 gaussian cloud，再在内存拼 `binary_little_endian` PLY 喂引擎（颜色 `(c-0.5)/SH_C0`、alpha 取 logit、scale 已是 log、quat 从 xyzw 转 wxyz，均实测校准）。④ 载入姿势：gsplat 的 PLY parser 要 `Response`、container 要 `ArrayBuffer`，url 还必须带扩展名，否则 `No parser found`。⑤ 取景：遍历全部 meshInstance 求并集并等两帧（蒙皮后 aabb 才准）——只按泼溅 aabb 取景会把人偶切出画面（实测）。⑥ 交互：自写轨道相机（单指旋转 / 双指缩放 / 滚轮），`FILLMODE_FILL_WINDOW` 否则 canvas 停在 300x150。⑦ `projects-ui.js`：`no3d()` 时点 3D 工程文案从「无法打开」改为 `openReadonlyViewer()` 跳查看器；卡片置灰保留可点并加 title。⑧ 缓存号 projects-ui v79→v80。探针 `tests/probe-v67.cjs` 41 项（静态 22 + CDP 19）：无 WebGPU 环境下 `?file=` 泼溅渲染（彩色像素 1944）、`?project=` 泼溅+道具+2人偶（render=5、包围盒半高 0.98）、`.spz` 工程渲染、`.ksplat` 明确报「不支持该泼溅格式」、返回首页仍正常。边界：**只读**——不做编辑、不写回工程；编辑仍需 WebGPU 设备 |

| **v68** | **场景工作台（能摆能存）+ 10bit 素材闸门与转码**（老板 2026-11-14 的两个真机问题）。<br>① **3D 工程不再"建不了"**：v66/v67 以「编辑器要 WebGPU」为由禁止创建，但「建工程 + 往场景放人偶/道具 + 拖拽缩放旋转 + 存回 `project.json`」全是纯实体变换加字节写盘，WebGL2 完全跑得动 —— 那条 WebGPU 依赖只在 `ProjectedSplatRenderer → StorageBuffer` 的初始化路径上。`viewer.html` 从只读查看器升级为工作台：底部工具栏（5 个内置角色 + 道具 GLB + 泼溅模型导入）、点选/拖动/双指缩放/旋转/删除、`保存` 按钮把快照写回工程并更新注册表 `hasModel`；新建 3D 工程直接进这里，已有工程从首页也路由到这里。<br>② **视频 `code=4` 是素材问题不是 App bug**：老板那 94 个片段经 ffprobe 全部是 H.264 **High 10 / yuv420p10le / 3840×2160**，Android 硬件 AVC 解码器只保证 8bit Baseline/Main/High，MediaCodec 直接拒绝，所以 42KB/1秒的 shot001 也放不出来。新增 `probeMeta` 回传 `profile`/`bitDepth`/`decodable`，命中 10bit 立刻停源、给明白话、露出「🔧 批量转 8bit」入口；内置 `MediaTranscodePlugin`（ffmpeg-kit-video 6.0.LTS **LGPL** 变体 + `h264_mediacodec` 硬件编码，避开 GPL 的 libx264）把原文件转码到同目录 `8bit/` 子目录，原素材不动；AKR 只打 `arm64-v8a`（abiFilters），仓库内 AAR 10.6MB、APK 约 +20MB。<br>③ 顺手修：`back()` 清空缩略图任务队列（真机日志里返回后 94 个任务继续刷「服务已停」）。<br>测试：新增 `tests/probe-v68.cjs` 55 条（含点选优先级、拖动写回、道具字节落盘、路由拦截），v67 41、v66 61、v65 34、v64 50、v63 37、v62 27、v61f 13、v60i 12、v59k 21、v58 23、v56 12、v49 全绿。 |
| **v69** | **角色描述字段改名 + 默认词库修复 + 上一级分镜清单自动导入**（老板 2026-11-15）。<br>① **marks.json 字段改名**：orig_char_desc → global_desc、dest_char_desc → prompt_extend，导出与回填同步（v-store.js 的 cGlobalDesc/cPromptExtend 读老数据兜底，写出去永远是 v69 新名；img-ui.js 导出与 uildExport 挂载全走新字段）。<br>② **默认词组改名**：原角色描述 → 全局描述、替换角色描述 → 提示词扩写；全局描述 组常驻默认词 启用思考。老数据（v1 的两个数组、v2 的旧组名）在 charcards.js 里就地迁移，新旧同名组按名合并取并集不丢词。<br>③ **修「默认词组不显示、只有新建分组才突然冒出两组」**：根因是 cardgroups-ui.js 调 CC.normalize(data) 却丢掉返回值，而 ormalize 以前返回新对象 —— data 从来没被补上 descGroups，而点「新建分组」走 ddGroup → ensureGroups 才真的补。现在双保险：调用方用返回值 + ormalize 就地写回入参。<br>④ **上一级 分镜清单.csv 自动导入**：SAF tree 授权不含父目录（这是 v51 以来一直修不好的真因）。新增原生 MediaServer.findSiblingCsv：用 tree 的 ootId 去掉最后一段反推父目录、列出直接子项找同名 CSV，拿到 document URI 后直接 eadText → pplyStoryboard 打多帧点，零按钮操作；探不到才自动弹一次 pickCsv 兜底，选完记进 meta.csvUri，以后打开工程直接读。<br>⑤ 顺手修：打标模式进入时撤销条没收起（v53b 定的行为在 v60b 重排工具栏时掉了一行，退出却在恢复，成了不对称）。<br>测试：新增 	ests/probe-v69.cjs 47 条（字段改名双向、旧组名迁移与并集、ormalize 丢返回值场景、原生父目录探测、上一级自动打点、兼容读）；charcards 34、export-chars 23、cardgroups 19、storyboard/groups/img-ops 全绿，v68 55、v67 41、v66 61、v65 34、v64 50、v63 37、v62 27+22、v61f 13、v60i 12、v60j 5、v59k 21、v58 23、v56 12、v53b 22、v53-M4 31、v49 全通过。 |
| **v70** | **WebGL2 渲染桥正式打包 + 引擎闸门修复**（老板 2026-11-15）。<br>① 桥层完整纳入发版流水线（WebGLSplatRenderer 已在 v69 实现）。<br>② **engine-gate.js 是真阻塞**：探不到 WebGPU adapter 就整个不加载引擎（window.scene 不存在），M6 上只显示一句「本机显卡未提供 WebGPU 适配器」。改为：无 WebGPU 但有 WebGL2 时照常加载引擎走桥；index.html 的 engine-gate.js?v=66 升到 ?v=69（缓存戳不升会拿到旧闸门）。<br>③ 验收：WebGL2 启动、3000 splats、instancingCount=24、CPU 排序、样本数据真实 nan=0、人偶/整层变换生效、异常=0。<br>④ 交付：APK 49.3MB → 7z 24.3MB，飞书已发。<br>⑤ 踩坑：artifact 直连下载仅 26KB/s（38MB 要 20+ 分钟），走代理 7890 → 818KB/s、15 秒。 |
| **v71** | **四项真机问题修复**（老板 2026-11-15）。<br>① **泼溅选点/游标点不动 → CPU 光线求交**：WebGL2 下没有 WebGPU 的深度 MRT 通道，camera.intersectMany 读回全空。新增 WebGLSplatRenderer.pickSplat()：CPU 光线×椭球求交，camera.intersectMany 在 scene.webglFallback 时路由到它，返回相同形状，上层无需改动。<br>**根因**：二次方程里 (射线起点 - 球心) 写成了 (球心 - 起点)，解出负根 → 静默失效。修正后 81 采样命中率 18→45，命中点表面误差 0.012（容差 0.25）。<br>② **网格和坐标轴没显示 → 线框网格 + 三色坐标轴**：infinite-grid 是全 WGSL（数组常量 + texture_2d + dpdx），WebGL2 编译失败，v69 主动跳过构造。改为固定跨度线框地面网格（20×20 单位、1 单位一格、5 格加粗）+ R/G/B 坐标轴，用 app.drawLine 画，每帧 138 条线。<br>③ **10bit 打不开 → 转码诊断**：新增 MediaTranscode.diagnostics()：ffmpeg-kit 版本、可用编解码器清单、上一条命令、上一条失败原因。长按视频工作台顶栏 🔧 弹出，同时写进 DebugLog。<br>**事实**：AAR 的 libavcodec.so 只有 h264_mediacodec（硬件），没有 libx264（LGPL 变体不带软件编码器）。<br>④ **加载错的 mp4 → clips/ 优先**：老板的分镜工程布局 = 父目录/clips/*.mp4 + 父目录/分镜清单.csv。原生新增 hasClips/clipsUri 返回、listFilesIn 列子目录、start 接受 subUri 索引子目录；JS 检测到 clips/ 就优先加载。findSiblingCsv 改为先找当前目录再反推父目录。<br>⑤ 回归：director 16/16、v13 15/15、project 27/27、v71 探针全绿。 |
| **v71-hotfix** | **修 CI 编译错误**：MediaTranscodePlugin.java 中 tail(String,int) 重复定义（文件里已有）。删掉新增的重复方法，复用已有的。 |
| **v72** | **10bit 门禁终于真正生效**（老板真机日志定位）：根因是 `probeCodec` 挂在了 MediaServer 插件上，而方法实际在 MediaTranscode 上 —— 门禁永远返回 null，代码在但不触发。改为先试 MediaTranscode、回退 MediaServer；`probeCodec` 传 `clipsUri` 而非 `folderUri`（文件在 clips/ 子目录里）；`resolveDocInTree` 改 `getDocumentId`（clipsUri 可能是文档 URI 不是 tree URI）。回归 director 16/16、v13 15/15、project 27/27。 |
| **v73** | **转码也走 clipsUri + 原生子目录修复**：`transcode()` 传的是父目录 `folderUri`，文件却在 `clips/`，导致 94 个片段全部 `Invalid URI`；改 `clipsUri \|\| folderUri`。`ensureSubDir()` 用 `getTreeDocumentId()` 只对 tree:// 有效，tree 是 clips/ 文档 URI 时拼出非法 URI，改 `getDocumentId()` 通吃两种。v72 门禁修复已确认生效（日志 CODEC-BLOCK profile=16 High 10）。 |
| **v74 / v74b** | **转码原生崩溃抢修**：真机日志显示转码线程 7 秒静默死亡（`tx write folder differs` 后无 TX ok / TX ERR，紧接冷启动诊断）—— 原生崩溃/OOM 杀，`catch(Exception)` 看不见。① 尝试顺序改为 **1080p 优先**（v73 是 4K 先跑，进程在 1080p 重试前就死了）；② `nlog()` 把原生阶段日志写进同一份 `cache/moyutai/debug.log`（DebugLogPlugin 导出那份），崩溃也留痕；③ `catch(Exception)` → `catch(Throwable)`；④ 换写目录时清 `clipsUri/clipsName/usedClips`，否则 folderUri 与 clipsUri 指向不同目录。v74b 修 CI 编译错误：Java 没有 `String(Uri)` 构造函数，改 `tree.toString()`。 |
| **v75** | **放弃 App 内转码，改格式说明（老板 2026-11-18 决策：A 方案）**：设备硬解无 High10、ffmpeg-kit LGPL 无 libx264，软件编码这条路不存在。① 顶栏 🔧 → 📄 **格式说明面板**（为什么失败 / 需要什么规格 / ffmpeg+HandBrake 命令）；② 删 JS 侧 `startTranscode` / `showTranscodeDiag` / `ensureWriteAccess`（净减 176 行）；③ Java `MediaTranscodePlugin` 原样保留（能力在、无入口）；④ `clipsUri` 失效清理移入 `refreshFolder()`（原本在被删函数里，漏了会导致换目录后仍去旧 clips/ 找文件）。探针 19/19 过，APK 49.3MB → 7z 24.3MB，已发飞书。 |
| **v75-docs / eng** | **仓库收口（2026-12-01）**：supersplat-main 引擎仓库正式提交 WebGL2 桥（12 修改 + 新增 `webgl-splat-renderer.ts`，commit `aa8cf00`，+1016/-45），终结「已构建发布但未提交」状态；`.gitignore` 加 `temp-build*.txt`。本次为纯文档/仓库治理，**未改任何 APK 代码，不出包**。 |
| **2026-12-01 关闭** | **ISS-003 / B-2026-11-15-3 关闭，10bit 不再处理**：老板确认「音视频已经默认把裁剪的视频转换 8bit 了」。上游 `av_workspace` 剪映链路的 `media_normalizer.py` 默认 `libx264 + -pix_fmt yuv420p`，进摸鱼台前的素材已是 8bit。因此 App 内转码（已在 v75 下线）与 PC 侧批转工作流**都不需要**，原计划 MYT-0002 取消。仅文档变更，不出包。 |
> v48d/v48e 的完整设计与踩坑记录见 `docs/VIEWPORT-NAV.md`。
> v49/v49b 的设计、决策与验证口径见 `docs/IMAGE-MODE.md`。
> v63 的分卷导出规则与兜底链路见 `docs/SHARE-SPLIT.md`。

## 6. 已知坑（血泪版）
- **门禁脚本必须随仓库走**——v49 门禁最初是 `temp/v49-gate.cjs` 临时文件，整理代码后没人同步它，出现「代码删了函数、门禁还在找函数里的字符串」的假失败。现为 `tools/ci/verify_v49.cjs`，改代码必须同步改门禁。
- **交付脚本改路径别用全局字符串替换**——v49d 事故：把 `v49-gate.cjs` 全局替换成 `tools/ci/verify_v49.cjs`，把 `WS + '/temp/v49-gate.cjs'` 也一起换成了 `WS + '/temp/tools/ci/...'`，路径多一层 `temp/` 直接 MODULE_NOT_FOUND。改路径先打印替换后的完整结果再执行。
- **只删 class 不清内联样式 = 页面关不掉**——v49c 事故：`open()` 为绕开样式表缓存把 `display:flex` 内联写死，`back()` 只 `classList.remove('open')`，内联样式仍然生效，页面继续盖在上面，表现为「点按钮没反应」。凡是内联设过 `style.display` 的容器，关闭时必须显式复位。

- **发版前核对发送路径与 APKBASE 一致**——v30 事故：打包改名了、feishu --file 没改。
- PowerShell `>` 重定向写 UTF-16LE；`cd` 不改 .NET 进程工作目录（`[IO.File]::ReadAllBytes` 要绝对路径）。
- CDP 截图后 WebView 无 preserveDrawingBuffer，隔帧 toDataURL 是黑的。
- 真机 CI 签名：workflow 内 `Verify signing certificate` 步骤已校验固定调试证书（`keystore/ss-debug.p12`），覆盖安装不再报「应用未安装」。
- WMI 启动的后台任务父进程是 WmiPrvSE，不受 exec Job Object 连坐；**不要** WMI+stdout 重定向，日志由脚本自写。
- **门禁断言别用全文关键字匹配**——v49 事故：检查「file input 不带 `accept`」的正则 `/type \*= *['"]file['"][^>]*accept/` 把注释里解释该约束的 `accept` 字样也匹配了，导致全绿代码被判失败、白等一轮 CI。改结构性断言（`!/.accept\s*=/`），或锚定到具体元素的属性。
- **`--registry` 救不了 lock 文件里的 resolved**——v55b 交付事故（2026-11-09）：npmmirror E500（yauzl tgz 表损坏），`npm ci --registry=官方` 照挂——package-lock.json 的 `resolved` 写死了镜像域名，registry 旗标不改变它。workflow 加 `sed` 改写 lockfile 域名兜底（`build-apk.yml`）。诊断套路：CI 挂在依赖安装时先用 jobs API 查失败步骤 + 拉日志原文，别盲目重跑（本次盲目重跑烧掉两轮 CI）。
- **分享/上传前先看目标平台的大小上限**——v63：视频打标包 40MB，飞书拒收 >30MB，用户在分享面板里选完会话才失败，白等一轮。凡是「导出 → 分享给外部」的链路，先在本地判定体积并按目标上限切卷；切卷名必须能被接收方/解压方识别（本项目沿用 `.001/.002` + `ExtractPlugin.stripVolume`）。
- **Capacitor 原生桥别用 `putExtra` 塞 Uri 列表**——`Intent.EXTRA_STREAM` + `ArrayList<Uri>` 会解析到 `putExtra(String, Serializable)` 重载，`Uri` 不是 Serializable，运行时抛异常。多文件分享必须 `putParcelableArrayListExtra`，且 `minSdk 23` 下不能用 `String.join`/`List.of` 这类 API 26+ 的语法糖。
- **进度卡在某百分比、日志戛然而止 = 进程被杀，不是抛错**——v62 事故（2026-11-13）：视频导出在 92% 消失，`DebugLog` 里连 `JS-ERR`/`REJ` 都没有。判断依据：全局 error/unhandledrejection 兜底没记录任何东西 → JS 从未走到抛错分支 → 渲染进程被系统 OOM 杀了。应对：① 关键日志必须 `await` 落盘（`dlog` 是 fire-and-forget，进程一死全丢）；② 排查「同一份二进制在内存里出现几次」——本案例是 base64 字符串 + ZIP 条目 + 最终 zip 三份；③ 4K canvas 33MB/张、每条 ref 一个视频解码器，都是必爆的组合。
- **导出的 JSON 不该重复 ZIP 里的二进制**——v62：`charcards.json` 内嵌 base64 是为了「单独拿 JSON 也能恢复」（卡组库需求），但视频打标包本身已经带 `chars/ + chars_full/`，再内嵌等于把同一份原图在内存里复制三遍。凡是「ZIP 里已有该文件」的导出路径，JSON 只写路径引用。
- **localStorage 里的只是派生副本**——v61e→v61f 连环返工（2026-11-12）：`CGFull.stripFull` 在 saveData 时把 `imgFull` 剥进 IndexedDB，任何只读 `CCG.list()` 的逻辑都拿不到原图。凡是要「复用已有卡组里的原图」，必须 `await CGFull.all(groupId)`；只读 list 的代码能跑、日志也像成功（`borrowed avatars=11`），但原图 0 张——**日志要分别记头像数和原图数**，混在一个数字里会掩盖问题。
- **导出的 JSON 体积随原图线性增长**——v61f 取消了 2.5MB 内嵌上限（老板要求单独导 JSON 就能完整恢复），代价是一套 11 角色 × 原图 2MB 的卡组会导出 ~30MB 的 charcards.json。日常分发仍以 ZIP 为首选（ZIP 里既有内嵌 JSON 也有 chars\_full/ 文件）；卡片数量大的库要提前提醒用户。
- **派生视图必须从事实源回写**——v55/v55b 连环返工（2026-11-09~10）：角色下拉是 activeId 的派生视图，却在恢复段和收尾段各自写一遍，收尾「默认激活」无条件覆盖恢复结果。修法：单一事实源（activeId），任何切层路径统一经 `switchTagLayer` 回写下拉；初始化顺序里"默认值"只允许在"无既有状态"时生效。
- **半透明不要画在 primitive 上**——v49b 事故：预览蒙版每笔 `rgba(...,0.82)` `source-over` 叠加，同一处涂 2 遍变 96.8%、3 遍 99.4%，被当成「厚度控制」。层内叠加 + 层统一半透明的场景，透明度放层上（CSS `opacity`），primitive 一律 `alpha=1`。
- **`height` 与 `padding` 相加**——`box-sizing` 默认 `content-box`，动态设 `height:52+inset` 再加 `padding-top:inset` 会得到 `52+2×inset`。凡是要「内边距从高度里吃」的容器，样式里必须写 `border-box`。

## 原型发布（GitHub Pages，2026-12-17 固化）

交互原型（HTML demo）发布到 GitHub Pages 给老板手机点验，是每个大需求的固定环节：

1. 原型文件放 prototype/<名称>-proto.html（单文件、无外部依赖、内存数据不持久化）
2. 发布路径（按可用性依次降级）：
   - 首选 git push origin main（SSH 443 备用通道已配：git push git@github.com:SinigLi/supersplat-apk.git HEAD:refs/heads/main，~/.ssh/config 已指 ssh.github.com:443）
   - https 直推被重置/超时时走 REST 管道：ullstack_workspace/temp/push-repath.cjs（在 apk 仓库根跑；本地基准树等价远端时设 BASE_SHA，注意 PowerShell 会弄坏 ^{tree} 语法，树等价校验用 .cjs 文件跑）
   - 注意：远端 main 由 REST 管道提交（本地链与其分叉），普通 git push 会报非快进——这不是网络问题，优先核对树等价后走 REST 管道
3. 发布后验证 https://sinigli.github.io/supersplat-apk/prototype/<文件名> 返回 200（HEAD 请求必须带 User-Agent 头），再发链接给老板
4. Pages 从 master/main 根目录发布（根目录模式），prototype/ 下的 html 直接以 /prototype/<文件名> 访问

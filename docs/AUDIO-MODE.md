# 音频模式（第三工程模式）· 现状与对齐计划

> 版本：v1.0（2026-12-01，摸查建档）· 维护者：全栈工程师
> 状态：**骨架可用，长期未维护**。实现停在 v46 口径，视频侧已迭代到 v75，两者脱节。
> 关联：`docs/IMAGE-MODE.md`（对照样板）、`docs/CHAR-TAG.md`（视频打标与遮罩）、`docs/CARDGROUPS-UI.md`（全局卡组）、`docs/RELEASE.md`（§5 版本历史）
>
> 老板 2026-12-01 定的方向：**音频与视频保持同一套导入/导出结构，要有角色绑定和打标，但打标不需要多角色、也不需要图片**——只记角色卡名字与相关描述，角色卡沿用全局卡组。

## 1. 实现形态（先搞清"两个模式一套代码"）

音频不是独立模块，和视频共用同一份代码，靠 `meta.mode` 分流：

| 文件 | 行数 | 作用 |
|---|---|---|
| `www/av-ui.js` | 2839 | 视频/音频共用的工作台 UI 层 |
| `www/av-store.js` | 478 | 纯逻辑层（工程/清单/标记读写），探针可直接测 |
| `www/av-viz.js` | 498 | 音频时频图（WAV 解析 / envelopeDb / detectSegments / stftDb） |
| `www/av.css` | — | 样式，`.av-audio-mode` 为音频专属分支 |

分流点统计：`mode === 'audio'` 13 处、`mode === 'video'` 6 处、`!==` 共 7 处。
**结论：音频是视频流程的半条分支，视频加功能时默认不会想到音频，这是脱节的根因。**

## 2. 现有功能清单（v46 口径）

### 2.1 已完成可用

| 能力 | 实现位置 | 说明 |
|---|---|---|
| 新建工程四选一 | `projects-ui.js:201` | 模型 / 视频 / 音频 / 图片，`mode:'audio'` |
| 工程列表模式标注 | `projects-ui.js:690` | 🎵 音频 |
| SAF 目录授权 + 持久化 | `av-ui.js:1114` `pickFolder` | `takePersistableUriPermission` |
| 音频文件列表 | `av-store.js:152` | `AUDIO_EXT = wav/mp3/flac/m4a/ogg/aac`，自然序 + 段号 |
| 播放 / 暂停 / 上下段 | `av-ui.js` AP 模块 | WebAudio 播放，不依赖 `<video>` |
| 步进（秒） | `av-ui.js:634` | 默认 0.05s，可改，存 `meta.stepAudio` |
| 时频图 | `av-viz.js` | 静音分段 `detectSegments`、STFT 谱 `stftDb`、缓存 `drawVizCached` |
| ✂ 分割点 | `av-ui.js:2136` | 音频按 `stepAudio` 量化，存秒 |
| ⤴ 并入前段 | `av-ui.js:2202` | `merge_prev` |
| ▦ 多帧点 | `av-ui.js:2212` | 音频存 `secs[]`，不存帧号 |
| 标记刻度显示 | `av-ui.js:1882` `renderTicks` | split / multiframe(secs) / char_ref 三种刻度都画 |
| 保存 | `av-ui.js:2316` `saveAll` | localStorage：`av-<名>-meta` / `av-<名>-marks` |
| 导出 | `av-ui.js:2586` `exportJson` | ShareOut 分卷（>500MB 且可多选）、Prog 进度、DebugLog |

### 2.2 导出结构（已对音频做过适配，这部分是通的）

`av-store.js:313 buildExport` 产出 `schema: 'moyutai.marks.v3'`：

```js
{ schema:'moyutai.marks.v3', mode:'audio', source_dir, /* fps 在音频下不输出 */ marks:[...] }
```

- `split` → 音频只写 `{ type:'split', at_seconds }`，**不写 `at_frame`**（v46 已修）
- `multiframe_ref` → 音频按 `secs[]` 展开成 `{ type:'multiframe', at_seconds }`
- 段序按 `seq` 降序（从后往前切编号不移位）

### 2.3 明确缺失

| 缺口 | 证据 | 影响 |
|---|---|---|
| **角色打标被硬拒** | `av-ui.js:1937` `return {ok:false, why:'音频模式无帧概念，不支持角色打标'}` | 功能不存在 |
| **角色卡选择器无入口** | `openGroupPicker` 存在但音频顶栏没有 🎭 | 无法绑定全局卡组 |
| **无任何导入** | 全文件只有 `exportJson`，无读回路径 | 改完只能重打 |
| **文案全是视频口径** | `av-ui.js:601/604/2789/2794/2802`「还没关联视频文件夹」「选择视频文件夹」「打开视频工作台失败」 | 音频用户看到视频文案 |
| **测试近乎为零** | 仅 `tests/probe-v45.mjs:218`「S4 音频扩展过滤」1 条断言 | 改动无回归保护 |
| **无专项文档** | 本文为第一份；`开发方案及计划.md` 里音频 P3 状态仍是 ⬜ | 无据可查 |

## 3. 与视频的差距（视频有什么，音频没什么）

| 能力 | 视频 | 音频 |
|---|---|---|
| 分镜清单 CSV 自动打点 | ✅ `applyStoryboard` + `clips/` 自动加载 | ❌（对应物应是 `切分清单.csv`） |
| 角色卡绑定（全局卡组） | ✅ `meta.charGroupRef` + 🎭 选择器 | ❌ 无入口 |
| 角色打标 + 遮罩 | ✅ `img.openTagMode`（多角色分层） | ❌ 被拒 |
| 缩略图 | ✅ 原生首帧 + 视频抽帧兜底 | 不适用 |
| fps 估算/手填 | ✅ `mkFpsChip` | 不适用 |
| 导出分卷 | ✅ | ✅ |

## 4. 已确认的代码缺陷（P0，按老板口径复核）

> 老板 2026-12-01 定口径：音频不要图片、只记角色卡名 + 描述、用全局卡组。
> 按这个口径复核，下列四处会**直接丢数据**，不是"缺功能"。

### 4.1 打标位置会被钉到 0 秒

`av-ui.js:1931 resolveTagTarget()`：先按"当前时刻是否已有 split/multiframe"定位，找不到就 `return {at: 0, kind:'first'}`。
这套逻辑为视频设计（必须挂在帧点上）。音频若直接放开拦截，**无论游标在哪都会打到 0 秒**，比硬拒更隐蔽。

**应改**：音频分支直接用 `curTime()` 按 `stepAudio` 量化（与 `markSplit` 同一套 `L.quantize`）。

### 4.2 导出会丢多角色 + 写假帧号

`av-store.js:394-421` 的 `char_ref` 挂载段是纯视频逻辑：

```js
var fr = frameAt(ref.at, fps);          // 音频下 fps 兜底 25 → 秒变假帧号
if (fr === 0) { node.chars = entries; return; }
var pt = points.find(p => p.at_frame === fr);   // 音频 point 只有 at_seconds → 永远找不到
if (pt) pt.chars = entries;
else { node.chars.push(entries[0]); }   // ← 兜底只 push 第一个，其余全丢
```

**应改**：音频走独立分支，按 `at_seconds` 匹配 point；段级 chars 全部写入，不截断。

### 4.3 去重口径不一致导致 40ms 内互相覆盖

`av-store.js:214 findCharRefAt(marks, seg, frame, fps)` 用 `roundFrame2(at,fps) === frame` 比较。
音频步进 0.05s，25fps 下 1 帧 = 0.04s → 网格对不齐，相邻两点可能被判同帧而覆盖。
`upsertCharRef` 本身按秒比较（`|m.at-at| < 1e-9`），**两处口径不一致**。

**应改**：音频统一按秒比较（带 `1e-6` 容差），不经过帧换算。

### 4.4 导出仍打包角色原图

`av-ui.js:2504 refCharNames` / `2513 buildCharGroupEntries` 把绑定过的角色 `chars_full` 全身 PNG 全塞进 zip。
视频要靠这些图做遮罩替换，**音频不需要图**（老板明确）。现状 = 白涨几十 MB + WebView 内存风险（v62 有过 20 个解码实例被系统杀的前例）。

**应改**：`meta.mode === 'audio'` 时跳过 `buildCharGroupEntries`，或只导出 `charcards.json` 的纯文字部分。

## 4.5 段号漂移：打标与「重新拆」的冲突（最高风险，务必先读）

老板 2026-12-01 15:08 指出的问题（原话：「标记 / 重新拆的流程要理解透…不是加个功能就完事」）。
代码核实后确认这不是理论风险，是**必然发生**的静默错误。

### 两套切分机制并存，各改各的

| 机制 | 位置 | 行为 |
|---|---|---|
| 摸鱼台内「✂ 分割点 / ⤴ 并入前段」 | `av-ui.js` | **只改标记数据**，不碰音频文件；段还是原来那个 wav |
| 外部 `audio_man.py split/merge/delete` | `shared_tools/aigc_replace_skill/tools/audio_man.py` | **改 CSV + 全量重建**：`_clear_regenerable` 删掉 `audio/*/segNNN_*.wav` 再按新 CSV 重切 |

### 致命点：段号会整体平移

`audio_man._renumber_rows()` 每次操作后都把段号**重排为连续 1..N**，并同步刷新三套链接列：

```
拆前:  seg003  seg004  seg005
在 seg003 中间切一刀 → 重排后:
       seg003  seg004 | seg005  seg006
                          ↑ 原来的 seg004 现在叫 seg005
```

而摸鱼台标记是**按段标签存**的：`av-store.js` 的 `char_ref = { id, type, seg:<段label>, at:<段内秒>, chars }`，
`segLabel()` 用文件名末尾数字（`parseSeq`）。

**后果**：只要在 PC 侧跑过一次 `split/merge/delete`，所有后续段号平移，
已打好的角色标签**全部错位**——而且数据还在、不报错、界面上看着正常。
比丢失更危险，因为不会有人去查。

### 三层处置（MYT-0002 的 F-18~F-20 / 阶段 0.5）

| 层 | 做法 |
|---|---|
| L1 检测 | 工程加载时比对段指纹（文件名 + 时长 + 起点秒），不一致就明确提示「清单已被外部重建，N 条标记可能错位」，不静默 |
| L2 锚定 | 每条段标记额外存 `start_seconds` 作为主锚点，`seg` 标签降级为仅展示。只要该段没被切开，起点秒就不变，重排后仍能归位 |
| L3 校验 | 提供「重新对齐」：按 `start_seconds` 就近匹配（容差 0.02s）把标记挂回新段号，列出 matched / unmatched 供人工确认，**不自动写入** |

**`start_seconds` 必须直接取自 CSV「起点秒」列**，不能靠段首帧或累计时长推算——
重建后累计时长会变，起点秒不会。

**结论：打标功能上线前必须先落地 L1~L3，否则打标结果是不可信的。**

### 4.5.1 重映射脚本：`audio_marks_remap.py`（2026-12-01 已实现）

L2/L3 的落地不是 App 内按钮，而是 **PC 侧脚本**（老板 2026-12-01 18:55 定的口径）：

```bash
cd ${MYT_CLAW_HOME}/shared_tools/aigc_replace_skill/tools
python audio_marks_remap.py <音频目录> --marks marks-audio-xxx.json
```

流程：摸鱼台打标导出 JSON → PC 侧 `audio_man split/merge/delete` → 跑本脚本 →
拿到重映射后的 JSON → 重新加载回摸鱼台继续。音频本来就切得好时全部 CLEAN、零改动放行，
一条路跑完批量处理。

**为什么视频侧没有这个**：`scene_marks.py` 把 marks JSON 当一次性输入消费掉
（改 CSV → 重建 → 归档快照），拆合点进去就结束了，下轮标记靠人重打。
音频要接着做批量替换，JSON 必须跟着活下来，所以必须新写。

**两个必须记住的坑（都踩过）**：

| 坑 | 现象 | 正确做法 |
|---|---|---|
| 用区间兜底匹配 | 真实数据段间有 **10 处静音空档**（最长 17.28s），空档里的陈旧起点秒会被吸进相邻段，制造**看着对的错误结果** | 只认「精确命中段起点」（容差 0.02s），命不中一律 unmatched 交人工 |
| target 写成 `seg001` | 摸鱼台按文件名去扩展名匹配 target；真实文件名是 `seg001_vocals.wav`，`parseSeq` 取末尾数字返回 null → 段标签退化成 `auto-N`，切开后照样整体平移 | target 取「人声片段」列去目录去扩展名 → `seg001_vocals` |

**另一条实证**：真实音频文件名末尾是 `vocals` 而不是数字，所以音频段的
`segLabel()` 一直是 `auto-N`（按顺序排），**这本身就意味着段号一改就整体错位**——
不是段号解析出数字才会错，是从来就没有稳定标识。这是 `start_seconds` 必须作主锚点的直接原因。

**不写回 CSV**：只输出 JSON + 报告，守住 G-1（`audio_man` 维护三套链接列，碰了只制造 diff）。

**自测**：`E:\Python311\python.exe shared_tools\tests\test_audio_marks_remap.py` → 31/31 PASS（2026-12-12 测试已迁至 shared_tools/tests/，工具库目录不放测试代码）
（原样放行 / 切开 / 合并 / 起点秒越界 / 空档 / 无锚点反查 / 无锚点无旧清单）

## 5. 结构对齐建议（待老板定，定了再写 MYT-0002 需求）

### 5.1 导入对应物：`切分清单.csv`

视频靠 `分镜清单.csv`（列：镜号 / 多参考图）自动打点。音频的对应物已经存在——
`av_workspace/tools/audio_man.py` 的**唯一真源** `切分清单.csv`：

```
段号,起点时间码,终点时间码,起点秒,终点秒,时长秒,人声片段,背景片段,原声片段[,说话人]
```

`audio_diarize.py` 还会写「说话人」列（spk1/spk2… 聚类编号）。
建议：读该 CSV 自动生成 **分割点**（起点秒 → split），说话人列**仅作参考显示，不自动绑角色**.

### 5.1.1 下游 CSV 工具实测（2026-12-01）

`shared_tools/aigc_replace_skill/tools/` 实测结论，**决定音频导入是否安全**：

| 函数 | 行为 | 结论 |
|---|---|---|
| `audio_check.read_manifest` | 首行表头，其余整行读入，不裁列 | 追加列不丢 |
| `audio_check.write_manifest` | `writerow(header)` + `writerows(rows)` | 整行原样写回 |
| `audio_man._renumber_rows` | 只改 `r[0]` 段号 + `stream_columns` 命中的三列 | 说话人/台词等追加列**保留** |
| `audio_check.stream_columns` | 按**列名**返回列号，缺失为 `-1` | 列顺序可变 |

真实 CSV 共 **11 列**（`audio_man` 默认表头只定义 9 列，说话人与台词由
`audio_diarize` + 字幕流程追加），实测样本：
`K:/AIGC工作目录/人物替换/魔女-第八集片段_无字幕/切分清单.csv`。

**因此**：摸鱼台以 CSV 为导入真源是安全的；但若要回写，必须按列名定位、
只改自己的列、保留 `utf-8-sig` 与列顺序。

### 5.2 打标界面：不能复用图片打标

`img.openTagMode` 是画布画遮罩的界面，强制要求 `frameCanvas`（底图）且 `resolveTagMasks` 开头就 `throw` 要求渲染模块。
音频不画图 → 需要独立轻量对话框：**选一个角色（全局卡组单选）+ 填两段描述**，返回
`chars: [{ name, global_desc, prompt_extend }]`。

字段口径沿用 v69 定名：`global_desc`（系统变量控制载体）/ `prompt_extend`（提示词扩展），
兼容老字段 `orig_char_desc` / `dest_char_desc`（`av-store.js:181 cGlobalDesc` / `:186 cPromptExtend` 已做兜底）。

### 5.3 三个待老板拍板的点

| # | 问题 | 备选 | 我的建议 |
|---|---|---|---|
| 1 | 标签绑在哪 | (a) 绑整段（与视频首帧 chars 同构，不动 schema）；(b) 绑任意时刻（需扩 schema 到秒级 chars） | **(a)**：音频分段由 VAD 按气口切出，一段基本对一人，且不用改 v3 |
| 2 | 一段能否多角色 | 只能一个 / 允许多个 | 需求里写死「**一段只记一个主角色**」（老板说不需要多角色打标）；对答场景若要多人，再单独提 |
| 3 | 说话人列是否自动绑角色 | 自动绑 / 只显示 | **只显示**：diarize 给的是 spk1/spk2 聚类号，不是角色卡名，自动绑会错 |

## 6. 验收基线（写需求时直接引用）

| 项 | 命令 / 口径 |
|---|---|
| 现有回归 | `node tests/probe-v45.mjs`（含 S4 音频扩展过滤） |
| 段序/量化单测 | `av-store.js` 的 `buildFileList` / `quantize` / `buildExport` 是纯逻辑，可新增 `tests/audio-marks.test.cjs` |
| 打到真机的端到端 | 需真机（SAF 目录 + WebAudio 解码），桌面 headless 测不出目录授权 |

## 7. 变更记录

| 日期 | 版本 | 内容 |
|---|---|---|
| 2026-12-01 | v1.0 | 首次摸查建档：功能清单、导出结构、四处 P0 缺陷、五个对齐方向、三个待拍板问题 |

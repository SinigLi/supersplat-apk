# MYT-0002 音频工作台 — 维护手册（给后续接手/排障用）

> 更新：2026-12-04 12:35 · 当前基线 supersplat-apk `83e030d`（APP_VER v100）· 状态：F-01~F-23 全部达成，QA 通过，真机确认无大问题

## 文件地图（谁管什么）

| 文件 | 职责 |
|---|---|
| `www/av-common.js` | 共享小工具（el/toast/dlog/fmt2），音视频共用 |
| `www/av-store.js` | **视频**存储 + 导出（音频分支已抽空）；`buildExport` 顶层 `target_language` 映射在 av-store.js:493 附近 |
| `www/av-audio-store.js` | **音频**存储：区间模型（`segRanges/segRangeList/rangeAt/pruneRanges/upsertSegCharRef/segCharRef`）、CSV 锚点解析（`anchorsFromCsv`）、导出文本补链（`mountText`） |
| `www/av-ui.js` | 壳 + 视频逻辑 + 打标弹层（音视频共用）+ `exportJson`（导出文件名按 mode 分流：音频 `marks-audio-`，v100） |
| `www/av-audio-ui.js` | 音频播放引擎（v76 抽出，渲染回调注入） |
| `tools/test-v94-range-model.cjs` 等 | 数据层回归（12 套，`tests/*.test.cjs` 批量跑） |
| `tests/v97-merge-range-dom.mjs` / `v98-stash-dom.mjs` / `v99-global-lang-dom.mjs` | 现行 DOM 探针（按选项内容定位，不依赖 UI 顺序） |
| `tests/archived-tests/` | 已淘汰探针存档（v79/v94-range-dom，带 `.archived-20261204` 后缀）；v78 已删除（git 历史可捞）；说明见 `tests/ARCHIVED-NOTE.md` |

## 数据契约速查（导出 JSON `moyutai.marks.v3`）

- 音频标记段级：`{ target: segNNN_vocals, start_seconds, duration, points[], regen, merge_prev?, chars[] }`
- `chars[]` 区间条目：`{ name, cardId, global_desc, prompt_extend, text_new?, text_src?, target_lang?, at_seconds? }`
  - **首区间 at=0 省略 at_seconds**（at>0 才带）
  - `merge_prev` 段的 at=0 区间**不导出**（归上一段）
  - `target_lang` 未设置不写字段；PC 侧回落顺序固定：`chars[].target_lang → 顶层 target_language → 不设语言`
  - `text_src_edited`（UI 内存名）导出为 `text_src`
- `regen` 只置位不清位：PC 侧显式写过的 true 永不被手机操作撤销
- CSV 输入认列名：「中文台词 / 中文翻译 / 中文」任一 → `text_zh`

## 打标页内部机制（改 UI 前必读）

1. **区间字段跟随**：`curRangeEntry()` 决定台词/语言/角色编辑落到哪个区间。
2. **切区间暂存**：`stashEdits()` 在 `selAt` 变化前把输入写进内存态区间条目；保存按钮走同一路径。预填未改 ≠ 用户输入；合并段头部不暂存。
3. **合并段头部区间（at=0）**：三处口径一致——打标页禁点（「归上一段（不打标）」）、段列表禁播、导出剔除 chars 条目。
4. **选择器纪律**：DOM 探针/自动化一律按选项内容定位（`sels.filter(s => [...s.options].some(o => o.value === 'X'))`），禁止 `querySelector('select')` 裸抓——v78/v94-range-dom 两代探针死于这个。
5. **UI 结构变更时**：同步检查旧探针选择器依赖，该归档就归档（跟着结构变更走，不跟送审走）。

## 打包交付（WMI 一条龙）

- 脚本：`fullstack_workspace/temp/<版本>-deliver/run.js`（CI 轮询→分片下载→解包→门禁→7z→`tools/feishu_send.py` 发飞书）
- 启动：WMI（`Invoke-CimMethod Win32_Process Create`），**启动即退不轮询**，完成靠脚本发飞书+自动唤醒
- 门禁坑（都已踩过）：
  - 正则匹配源码字面量（`\uXXXX`）用 indexOf，别写正则转义
  - 版本号拼正则先剥前缀：`vnum = VER.replace(/^v/,'')`（否则 `v=v99` 匹配不上 `v=99`）
  - 版本升级全文搜旧版本号残留（缓存键检查/APP_VER）
- 交付包只留 `media/` 最新版

## 版本史（阶段 5）

v94 区间模型 → v95 区间播放+regen 自动置位 → v96 原台词可编辑+中文列+语言下拉+导出补链 → v97 区间级字段+merge/split 共存 → v98 切区间暂存 → v99 全局语言 → v100 F-12 文件名区分

## QA 评审链（全部闭环）

STAGE5_HANDOFF（送审）→ QA_REVIEW（有条件通过+3 条件）→ 复核（3 条件落实+追加 1 条：v94-range-dom 归档）→ 全部落实（`351d78e`）→ 收口（STAGE5_CLOSEOUT.md）→ F-12 补齐（`83e030d`）

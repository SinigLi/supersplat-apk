# 阶段1/阶段2 DOM 探针已被取代声明（QA 放行条件①）

- `tests/v78-stage1-dom.mjs`、`tests/v79-speaker-dom.mjs` 是阶段 1/2 时代的 DOM 探针，
  断言基于当时的数据契约：
  * v79 读取 `char_ref.chars[0]`（阶段2 段级 chars 数组），v94 区间模型后该字段已删，
    产物改为 `ranges[]`，探针第 3 步必 FATAL；
  * v78 依赖打标弹层的 `select.avs-addsel`（角色选择下拉），v92 引入 chip+下拉改版时存在，
    v94 重写打标弹层后该选择器不存在，3 条断言必 FAIL。
- QA 2026-12-04 复跑裁定：探针过期，非产品回归；现行契约由
  `tests/v97-merge-range-dom.mjs`（区间模型/字段/合并段）、
  `tests/v98-stash-dom.mjs`（切区间暂存）、`tests/v99-global-lang-dom.mjs`（全局语言）覆盖。
- 处置：**声明取代**。v79 重命名加 `.archived-20261204` 后缀移入 `tests/archived-tests/` 保留存档；
  **v78 为直接删除**（QA 复核指出的出入，已按实际处置修正本声明）——内容可从 git 历史捞回
  （`git log --diff-filter=D -- tests/v78-stage1-dom.mjs`）。两者都不再被批量回归命中。
  若后续需要阶段1/2 UI 级回归，按当前契约重写，不复活旧断言。

## 追加归档（2026-12-04 QA 复审）

- `v94-range-dom.mjs` → `archived-tests/v94-range-dom.mjs.archived-20261204`。
  依据（QA 五提交快照二分）：v96 把目标语言下拉插到打标弹层 body 首位后，
  旧探针 `body.querySelector('select')` 抓到的是语言下拉（10 个选项）而非角色单选，
  角色选不上导致 7 条连锁失败（HEAD 9/17）。选择器过期，非产品回归——与 v78 的
  avs-addsel 同族。现行区间契约由 `v97-merge-range-dom.mjs`（19/19，按选项内容定位）
  与 `tools/test-v94-range-model.cjs`（26/26，pruneRanges 数据层仍覆盖）盖住。

裁定依据（QA 原文引用）：v79 崩溃点已用当前数据层离线复现（applySpeaker 产物 ranges）；
v78 选择器在 v94 重写打标弹层时被删（v92 同步过 v78、v94 漏了）。

—— fullstack_engineer 2026-12-04

# 学习手册自动化流程成熟度报告

生成日期：2026-05-24

## 结论

当前流程已改为 editable-first：单册默认生成可编辑 HTML 母版和 QA 报告，老师修改后再导出 HTML 或原彩 PDF。距离“多线自动产出数本高质量手册”还差三类能力：

1. 内容源头需要从“PPT 推断”升级为“课程大纲为真源，PPT/PDF 为素材和版式线索”。
2. QA 需要从“产物是否存在”升级为“内容、视觉、教学、可编辑性都可评分”。
3. 批量流程需要从“能启动多册”升级为“可恢复、可重跑失败项、可追踪问题类型”。

这次已经补上的底层改进：

- 新增 `agent.md`，把 Karpathy-inspired agent 原则和本项目 SOP 合并成长期工作准则。
- 新增 `scripts/run_batch.js` 和 `npm run pipeline:batch`，支持多册发现、并行运行、dry-run 和批量报告。
- 修复关键失败语义：可编辑母版/标准报告缺失时，单册 pipeline 不应伪成功。
- 主流程不再默认导出 PDF，避免生成链路臃肿；PDF 由编辑器在修改后导出。
- 新增 `scripts/extract_course_outline.py` 和 `npm run outline:extract`，可把课程大纲 Excel 转为 `input/course_outline.json`。
- `run_pipeline.js` 会自动发现课程大纲并生成结构化 outline JSON。
- `build_lessonData.js` 已开始优先使用课程大纲中的 vocabulary、phonics、letter words 和 sentence frames。

## 当前流程地图

1. 输入：课程大纲 Excel、PPT/PDF、`图片素材/`、字体。
2. 分析：PPT 文本、PPT 图片对象、PDF 页面信息、课程大纲结构化数据。
3. 内容生成：`lessonData.json`。
4. 素材绑定：PPT 原始媒体 + 设计素材 + 已知 fallback。
5. 渲染：`teacher_editable.html`。
6. 老师修改后从编辑器导出 HTML 或原彩 PDF。
7. 标准报告：`standards_report.md/json`。
8. 批量报告：`batch_report.md/json`。

## 最大风险

### 1. 内容一致性风险

过去主要依赖 PPT/PDF 推断词汇和句型，容易漏掉课程大纲中的教学目标。现在已接入课程大纲，但还需要把冲突检测做完整：

- 大纲有但 PPT 没有。
- PPT 有但大纲没有。
- 句型里的目标物和 vocabulary 不一致。
- Phonics letter 与 example word 不匹配。

建议下一步输出 `content_alignment_report.json`。

### 2. 素材绑定风险

目前图片绑定仍然偏启发式，U14 LC1 还有已知课程特例。长期应建立 `asset_registry.json`：

- 每张图片记录：主题、人物、性别、物品、场景、透明度、是否白底、主体 bbox、推荐用途。
- 绑定时给出 confidence。
- 低 confidence 自动进入 QA。

### 3. 视觉 QA 不够细

当前 contact sheet 有助于人工快速看，但机器判断还不够。建议拆成几个自动分数：

- page_density_score：页面是否过空。
- text_overflow_score：文字是否出框。
- cutout_residue_score：是否有白边、绿边、棋盘格。
- face_occlusion_score：人物脸是否被遮挡。
- object_presence_score：句型练习是否出现目标物。
- editability_score：关键元素是否可被编辑器选中。

### 4. 批量生产恢复能力不足

已有 batch runner，但还需要：

- `--resume`：跳过已成功册。
- `--rerun-failed`：只重跑失败册。
- `--fail-fast`：严重错误时停止。
- 每册写 `run_manifest.json`，记录输入文件 hash、规则版本、模板版本、执行时间。

## 推荐优先级

### P0：让自动化不会骗人

- 关键产物缺失必须失败。
- Batch 不能只相信退出码。
- 外部命令必须超时。
- 失败原因必须写入机器可读报告。

当前已完成大部分。

### P1：让内容源头稳定

- 课程大纲抽取为 source of truth。
- 自动生成 content alignment report。
- `lessonData` 中写入 outline source、lesson range、unit title。
- 大纲/PPT/PDF 冲突进入 standards report。

当前已完成第一步。

### P2：让设计质量可评价

- 把用户历史反馈转成视觉检查规则。
- 空页、标题层级、词图融合、抠图残留、人物遮挡都要能自动标注。
- 将原版优质页面作为 golden references，建立 page-type benchmark。

### P3：让老师修改更像 PPT

- 可编辑元素覆盖率统计。
- 图片替换、裁剪、层级、多选、撤回都要纳入 smoke test。
- 导出 HTML 或原彩 PDF 前检查是否还有编辑工具条。

## 受 Karpathy Guidelines 启发的执行方式

后续 agent 不应只接收“改好看一点”然后盲改，而应先把目标拆成可验证指标：

- 好看 = 页面密度、层级、主体比例、色彩协调、内容完整。
- 标准 = 内容来自大纲、页面类型符合 SOP、产物齐全。
- 自动化 = 可批量、可失败、可恢复、可报告。
- 可编辑 = 元素可选、可拖、可缩放、可替换、可撤回。

这类规则已经写入 `agent.md`，后续每次修复应优先沉淀到规则或检查中，而不是只修一个截图。

## 建议下一步

1. 增加 `content_alignment_report.json`。
2. 增加 `asset_registry.json` 生成脚本。
3. 增加 `qa_findings.json`，按页输出问题列表。
4. 为 `teacher_editable.html` 增加可编辑元素覆盖率检查。
5. 给 batch runner 增加 `--resume` 和 `--rerun-failed`。

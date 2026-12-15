# M0 侦察记录

本文件记录 M0 阶段需要由人确认的事实与决策。评测数字由脚本生成：`npm run eval:resume`（M2 真实规则解析器，见 `reports/eval-resume.md`）、`npm run eval:matching`（M3/M5 扫描匹配，见 `reports/eval-matching.md`）、`npm run e2e`（真实 Chromium，见 `reports/e2e-report.md`）；`npm run probe` 保留为 M0 静态预测/门户盘点基线（见 `reports/probe-report.md`）。

## 进度

- [x] TypeScript 脚手架、测试框架与可复跑评测脚本
- [x] 示例语料的基线报告可生成（`fixtures/predictions/` 保留 M0 静态预测基线；实际解析质量由 `eval:resume` 评测真实规则解析器）
- [x] 收集虚构港校学生简历语料：已建 7 份虚构语料（`sample-student-a` 至 `sample-student-g`）。未达到 10–20 份目标，未使用真实未成年人数据，后续可按需继续补充
- [x] 建立 4 个虚构申请门户快照（`sample-application-form`、`brightpath-primary`、`harbour-secondary`、`sunrise-primary`），用于验证字段扫描、匹配、适配器与 E2E；未抓取真实学校网站
- [x] 首批“目标门户”暂以 4 个虚构夹具定型覆盖形状；真实学校门户清单需在接入真实页面后由使用反馈确认
- [x] 选定简历解析方案：本地确定性规则解析为默认，用户自带 API Key 的 OpenAI 兼容大模型解析为可选

## 首批门户 / 夹具清单

以下全部为虚构示例站点，域名使用 `.example.hk` / `example-school.hk` 占位，**不代表任何真实学校**。

| 门户 / 夹具 | 学段 / 场景 | 快照目录 | 适配器 | 状态 |
| --- | --- | --- | --- | --- |
| 通用申请表示例（Example School） | 小学申请通用表单 | `fixtures/portals/sample-application-form/` | 无（通用匹配兜底） | 已纳入 `eval:matching`、`tests/adapters.test.ts`、E2E 场景 A |
| Brightpath Primary School（虚构） | 小学，Shadow DOM、已有内容、适配器确认/跳过 | `fixtures/portals/brightpath-primary/` | `brightpath-primary` | 已纳入匹配评测与 E2E 场景 B |
| Harbour Secondary School（虚构） | 中学 S1，繁体标签、`aria-label`、弱提示确认、忽略编号 | `fixtures/portals/harbour-secondary/` | `harbour-secondary` | 已纳入匹配评测与 E2E 场景 C |
| Sunrise Primary School（虚构） | 小学 P1，简繁混用、适配器、歧义字段、列表确认 | `fixtures/portals/sunrise-primary/` | `sunrise-primary` | 已纳入匹配评测与 E2E 场景 D |

> 真实学校门户接入流程见 [已支持站点与覆盖范围](../guides/supported-sites.md)：保存脱敏快照 → 补 `expected.json` → 增加站点隔离规则 → 跑 `eval:matching` 与 E2E → 更新站点清单。

## 简历解析方案对比

| 方案 | 接入方式 | 隐私边界 | 结论 |
| --- | --- | --- | --- |
| 本地规则抽取 `src/resume/rules-extractor.ts` | 默认方案，零网络、零 Key、确定性解析；支持 PDF / DOCX / TXT / MD 文本抽取 | 数据不离开本机浏览器 | **采用为默认方案**：7 份虚构语料 110 个期望字段全部正确、核心字段 100%、溯源 100% |
| OpenAI 兼容大模型解析（BYOK）`src/resume/llm-extractor.ts` | 用户在弹窗填写 Base URL / 模型名 / API Key；仅解析时把简历提取文本发往用户配置端点；输出经 Schema、值校验与 `sourceSnippet` 原文溯源边界过滤 | 不经过自有服务器；API Key 仅存本机；需要用户信任所选模型服务商；按需请求该端点源权限 | **采用为可选方案**：边界与单测已实现，尚无真实模型端点的线上评测，上线前需人工联调 |
| 自建服务端解析 | 上传简历到自有服务 | 需在服务端存储/处理未成年人简历，违反“不在服务端存储简历或档案”范围约束 | **不采用** |

## 语料说明

- 公开仓库只放虚构或不可逆匿名化的语料，不放真实未成年人个人资料。
- 每新增一份简历语料：放在 `fixtures/resumes/<case>/`，写入 `resume.md` 与 `expected.json`，运行 `npm run eval:resume` 更新解析评测（如维护 M0 静态预测基线，再更新 `fixtures/predictions/<case>.json` 并运行 `npm run probe`）。
- 每新增一个门户夹具：放在 `fixtures/portals/<site>/`，包含 `index.html` 与 `expected.json`（`url`、`fixture`、`profileCase`、`adapterId`、`expectedSummary`、逐字段期望，可选 `unlabeledFields`），运行 `npm run eval:matching`、`npm test`；涉及端到端填写时同步更新 `scripts/e2e-extension.ts` 并运行 `npm run e2e`。

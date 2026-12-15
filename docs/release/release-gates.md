# 发布门禁与反馈闭环

最近一次完整门禁：2026-12-15（v0.1.0，全部通过）。

## 一键门禁

```sh
npm install
npm run gate
```

`npm run gate` 依次执行：

1. `npm run typecheck`：TypeScript 严格类型检查（含 `noUncheckedIndexedAccess`、`exactOptionalPropertyTypes`）。
2. `npm test`：Vitest 单元与回归测试（8 个文件、94 个测试）。
3. `npm run eval:resume`：M2 简历解析评测，写入 `reports/eval-resume.md`。
4. `npm run eval:matching`：M5 表单匹配评测，写入 `reports/eval-matching.md`。
5. `npm run e2e`：真实 Chromium 加载 MV3 扩展端到端测试，写入 `reports/e2e-report.md`。
6. `npm run package:extension`：正式构建 `dist/extension` 并打包自校验 ZIP 到 `dist/hk-school-application-helper-v0.1.0.zip`。

`npm run probe` 是 M0 的静态预测/门户盘点基线脚本，生成 `reports/probe-report.md`，不替代上述 M2/M4 发布门禁。

## 门槛与最新结果

| 门禁 | 门槛 | 最新结果 |
| --- | --- | --- |
| 类型检查 | 0 错误 | 通过 |
| 单元/回归测试 | 全部通过 | 94 / 94 通过（8 个文件，含适配器、填写、归档、权限校验） |
| M2 解析评测 | 核心字段准确率 ≥ 95%；错填 + 多填 = 0；溯源覆盖 100%（漏填与错填分开报告） | 7 份虚构语料、110 个期望字段：正确 110（100.0%），核心字段 85/85（100.0%），错填 0、多填 0、漏填 0，溯源 110/110（100.0%） |
| M5 匹配评测 | 匹配准确率（status + key + fillValue 全对）≥ 95%；字段 key 正确率 ≥ 95%；结构一致率 100%；所有安全计数为 0；汇总指标无差异 | 4 个虚构站点、47 个期望字段：匹配 47/47（100.0%），key 47/47（100.0%），结构 47/47（100.0%），标签提取 46/47（97.9%，1 个故意无标签字段），可填值精确率 40/40（100.0%）；歧义 1 个误填 0；错填 0、不可填被填 0、需确认降级 0、漏扫/多扫 0、汇总不符 0 |
| M4/M5 真实浏览器 E2E | 全部断言通过；4 个虚构站点；关键字段错填 0；永不触发 submit；撤销有效 | 137 / 137 检查通过，0 失败（场景 A–E，含 shadow DOM、覆盖已有值、撤销保留手动修改、修正记录导出与删除本地数据） |
| 发布包 | MV3；权限严格为 `activeTab` / `scripting` / `storage`；无 `host_permissions`；ZIP 可自检且可被系统 `unzip -t` 验证 | 通过，`dist/hk-school-application-helper-v0.1.0.zip`（6 个文件，约 44 KB） |

说明：

- 所有简历与门户评测夹具均为虚构数据；E2E 站点由 Playwright 本地路由返回夹具 HTML，不访问真实学校网站，也不调用真实大模型端点。
- E2E 专用构建 `dist/extension-e2e` 为了在无用户手势的自动化环境中注入内容脚本，额外添加了 4 个虚构站点的 host 权限；正式构建与上架 ZIP 绝不含 `host_permissions`，打包脚本会显式校验。

## 改动回归规则

任何提示词、字段字典、扫描/匹配规则、填写执行器或站点适配器改动，发布前必须：

1. 先运行 `npm run gate`；任何指标回退或失败都不得发布。
2. 为新发现的漏填、误填、歧义或站点结构补一个回归夹具：
   - 解析问题：在 `fixtures/resumes/<case>/` 增加虚构或不可逆匿名化的简历与 `expected.json`，必要时调整 `src/resume/rules-extractor.ts` 或提示词；
   - 匹配问题：在 `src/domain/field-dictionary.ts` 增加别名/约束，或在 `fixtures/portals/<site>/expected.json` 增加字段期望；
   - 站点问题：在 `src/adapters/sites.ts` 增加站点隔离规则，并确保 `tests/adapters.test.ts` 的自动遍历覆盖新夹具；
   - 填写问题：在 `tests/filling.test.ts` 或 `scripts/e2e-extension.ts` 补断言。
3. 确认 `reports/` 中评测与 E2E 数字没有回退（允许提升或保持不变）。
4. 版本号变更时重新运行 `npm run package:extension`，核对 ZIP 内 `manifest.json` 权限与版本。

## 反馈闭环（人工修正 → 回归语料）

- 用户在“我的档案”中修改标量字段并保存时，扩展将 `previousValue` / `nextValue` / `correctedAt` 记入本机 `hksa.corrections.v1`（最多 200 条）。
- 档案区出现“导出修正记录”按钮后，可导出 JSON（`schema: hksa.corrections.export.v1`），用于离线复盘；导出仅在本机生成文件，不上传。
- 维护者收到修正记录后，先做不可逆匿名化，再将其转化为：
  - 新的虚构简历夹具或现有夹具的期望更新；
  - 字段字典别名/优先级规则；
  - 匹配或适配器回归测试。
- 严禁将包含真实未成年人姓名、证件号、电话、住址、邮箱或学校信息的原始导出直接提交到公开仓库、Issue 或测试夹具。

## 报告与证据

完整报告索引与复跑方式见 [reports/README.md](../../reports/README.md)。

| 报告 | 生成命令 | 内容 |
| --- | --- | --- |
| `reports/eval-resume.md` | `npm run eval:resume` | 7 份虚构简历的规则解析逐字段结果、核心准确率、错填/漏填与溯源 |
| `reports/eval-matching.md` | `npm run eval:matching` | 4 个虚构站点的字段结构、状态、key、fillValue、安全计数与门槛 |
| `reports/e2e-report.md` | `npm run e2e` | 真实 Chromium 中加载扩展后的 137 项断言明细与环境边界 |
| `reports/probe-report.md` | `npm run probe` | M0 预测抽取基线与门户字段盘点快照（同时生成 `probe-resume.md` 与 `probe-portals.md`） |

## 发布清单

- [ ] `npm run gate` 全绿，阅读 [reports/README.md](../../reports/README.md) 中的最新报告确认无回退。
- [ ] 核对 `dist/extension/manifest.json` 权限为 `activeTab` / `scripting` / `storage`，无 `host_permissions`。
- [ ] 解压 `dist/hk-school-application-helper-v0.1.0.zip` 或加载 `dist/extension` 到 Chrome 开发者模式，手工完成一次“解析 → 扫描 → 填入 → 撤销 → 删除档案”。
- [ ] 更新版本号、更新 [隐私政策](privacy-policy.md) 生效日期与变更说明。
- [ ] 按 [上架文案](store-listing.md) 准备图标与截图等商店素材并提交审核（外部步骤）。
- [ ] 如需宣称支持真实学校门户，先完成该门户页面快照、站点适配器、回归夹具与真实页面端到端验证（见 [已支持站点](../guides/supported-sites.md)）。

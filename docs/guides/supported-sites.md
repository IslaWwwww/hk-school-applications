# 已支持站点与覆盖范围

更新时间：2026-12-15（v0.1.0）

## 范围说明

- 当前所有“站点适配器”与端到端验证均基于仓库内的**虚构站点夹具**（`fixtures/portals/*`），域名为 `.example.hk` / `example-school.hk` 占位地址，不声称支持任何真实学校申请门户。
- 真实学校门户上线前，需按实际页面补充快照、适配器规则、回归测试与真实页面人工验收；具体流程见文末。
- 匹配主链路不调用大模型：通用匹配器按字段字典别名、控件类型、选项语义与值校验进行确定性打分，站点适配器只补充站点专属标签、歧义/确认/忽略与跳过规则。

## 覆盖清单

| 站点 / 夹具 | URL 匹配前缀 | 档案 | 扫描字段 | 自动 | 需确认 | 歧义 | 未匹配 | 跳过 | 已有内容 | 可填值字段 | 匹配准确率 | E2E |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 通用匹配（无适配器）`sample-application-form` | 任意 http/https 页面 | `sample-student-a`（14 个已解析字段） | 13 | 9 | 2 | 0 | 2 | 0 | 0 | 11 | 100.0%（13/13） | 通过（场景 A） |
| `brightpath-primary`（虚构） | `apply.brightpath-primary.example.hk/admission` | `sample-student-d`（24 个已解析字段） | 11 | 8 | 1 | 0 | 0 | 2 | 1 | 9 | 100.0%（11/11） | 通过（场景 B） |
| `harbour-secondary`（虚构） | `admissions.harbour-secondary.example.hk/s1` | `sample-student-g`（19 个已解析字段） | 10 | 7 | 2 | 0 | 0 | 1 | 0 | 9 | 100.0%（10/10） | 通过（场景 C） |
| `sunrise-primary`（虚构） | `e-admission.sunrise-primary.example.hk` | `sample-student-f`（17 个已解析字段） | 13 | 9 | 2 | 1 | 0 | 1 | 0 | 11 | 100.0%（13/13） | 通过（场景 D） |

汇总：4 个站点、47 个期望字段，匹配准确率 47/47（100.0%），字段结构一致率 47/47（100.0%），可填值精确率 40/40（100.0%），歧义字段误填 0、错填 0、不可填被填 0、需确认降级 0。标签提取率 46/47（97.9%），差异来自 `sample-application-form` 中一个故意无标签的兜底字段。

## 各站点规则与已知限制

### 通用匹配（`sample-application-form`）

- 覆盖：学生中文姓名、英文姓/名、出生日期、性别（radio）、邮箱、联络电话、住址、现读学校自动匹配；`hkid_name`（含 HKID/姓名标记的英文姓名栏）与 `home_tel`（住宅电话）降级为“需确认”。
- 限制：
  - 未匹配字段不填：`applying_level`（申请年级）与无标签的 `f12` 保持为空，需用户手动填写。
  - 字段标签同时匹配多个档案字段时标为歧义并禁用勾选，不自动填写。
  - 页面已有内容的字段默认跳过，覆盖需在扩展中显式开启。
  - 复选框（如声明）与未识别字段不会被自动勾选或填写。

### Brightpath Primary School（虚构适配器 `brightpath-primary`）

- 覆盖：中文姓名、英文姓/名、出生日期、性别（`role="radiogroup"` 组标签）、国籍（下拉框语义映射，如 `CA`）、邮箱（页面已有内容时默认跳过，可开启覆盖）、内联脚本注入的开放 Shadow DOM 中的监护人电话。
- 规则：
  - `Student Name (English)` → `fullNameEn`，状态“需确认”，理由提示需与出生证明书一致；不会自动填入。
  - `entry_level` → 跳过，理由“申请入读年级需由申请人在页面手动选择”。
  - 确认声明复选框不勾选。
- 已知限制：
  - “Applying for Entry Level”需手动选择。
  - “Student Name (English)”默认需确认。
  - 页面已有内容字段默认跳过。

### Harbour Secondary School（虚构适配器 `harbour-secondary`）

- 覆盖：学生中文姓名（站点专属标签 `學生姓名`）、英文名（`aria-label`）、性别（fieldset/legend radio）、出生日期、香港身份证号码、出生证明书编号（`Birth Certificate No.`）、住址（textarea）、自动填写 7 项。
- 规则与限制：
  - `Parent/Guardian Name (Chinese)` 无法从通用标签区分父亲/母亲，仅按父亲姓名预填并标为“需确认”。
  - `Application Reference No.` 被忽略并标记跳过（理由：申请编号由校方系统生成，无需填写）。
  - `student_mobile` 仅通过 placeholder 弱提示识别为电话，置信度 0.6，默认“需确认”，不会自动填入。

### Sunrise Primary School（虚构适配器 `sunrise-primary`）

- 覆盖：準小一生中文姓名、性别（下拉语义映射 `F`）、出生日期、国籍（按 option value `British` 匹配）、联络电话、电邮地址、住址、现正就读小学、现读年级自动匹配（共 9 项自动）。
- 规则与限制：
  - 站点专属标签 `準小一生中文姓名`、`電郵地址`、`現正就讀小學` 自动填写。
  - `出生證明書上英文姓名` → “需确认”；`課外活動及獎項` 列表字段 → “需确认”；均不会自动填入。
  - 标签“中文姓名 English Name”同时匹配 `fullNameEn` 与 `studentNameZh`，标为“多字段歧义”，勾选框禁用，永不自动填写。
  - 确认声明复选框与隐藏 token 字段不勾选/不修改。

## 表单能力边界

| 能力 | 状态 | 说明 |
| --- | --- | --- |
| `input` 文本/邮箱/电话/日期/数字/URL | 支持 | label、`aria-label`、`aria-labelledby`、fieldset/legend、placeholder 弱提示、name/id 兜底；使用原生 value setter 并派发 `input` / `change` 事件 |
| `textarea` | 支持 | 同上，用于住址、奖项等 |
| 原生 `select` | 支持 | 按 option value、文本与语义（性别、国籍、年级等）匹配 |
| `radio` / `checkbox` | 支持 | radio 按组处理并匹配选项标签；复选框默认不自动勾选（声明类字段跳过） |
| 开放 Shadow DOM | 支持 | 扫描宿主元素的 `shadowRoot`（Brightpath 夹具已验证） |
| `iframe` 内表单 | 不支持 | 仅扫描当前文档及其开放 Shadow DOM，跨域/同源 iframe 尚未处理 |
| 非原生自定义下拉 / 富文本组件 | 不支持 | 仅识别原生 `select` / `input` / `textarea` |
| 多页向导 / 动态新增步骤 | 未自动化 | 每一步需用户重新扫描当前页面 |
| 隐藏字段、提交/按钮、密码、文件上传 | 不填写 | 扫描时直接跳过；不处理验证码与文件上传 |
| 已有内容字段 | 默认跳过 | 可在扩展中开启“覆盖页面已有内容”，撤销时恢复旧值 |
| 自动提交 | 永不发生 | 代码中不存在提交动作；E2E 断言 `submit` 事件计数为 0 |
| 撤销 | 支持 | 仅撤销本次写入且未被用户手动修改的字段；之后手动改过的字段保留 |

## 接入新站点/真实门户的流程

1. 将目标页面（脱敏后无真实个人资料）保存为快照 `fixtures/portals/<site>/index.html`，并添加 `fixtures/portals/<site>/expected.json`（含 `url`、`profileCase`、`adapterId`、`expectedSummary`、逐字段 `key/status/fillValue`）。
2. 将目标页面 URL 路径前缀与站点规则加入 `src/adapters/sites.ts`（仅在确有站点专属标签/确认/忽略/跳过需求时）；仅域名或路径变更不影响其他站点。
3. 在 `fixtures/resumes/` 增加或复用虚构档案，覆盖该页面需要的字段。
4. 运行 `npm run eval:matching` 与 `npm test`：`tests/adapters.test.ts` 会自动发现新夹具并断言逐字段一致、无危险填充。
5. 在 `scripts/e2e-extension.ts` 增加该站点夹具与场景，运行 `npm run e2e` 在真实 Chromium 中验证填写、撤销与不提交。
6. 更新本文档的成功率与已知限制，并按 [发布门禁](../release/release-gates.md) 通过完整门禁后再发布。

# 开发路径

香港中小学申请助手：把学生简历解析为结构化档案，并在学校申请网页上一键填入表单。

方法论参考 pstack 的 principle 技能。每个阶段都以可测量的结果收尾。

## 1. 范围

### 核心功能

1. 上传简历后，自动解析为结构化字段。
2. 在申请网页打开插件，自动填写表格内容。

### 明确不做

- 自动注册账号、输入或保存密码。风险过高，已移出产品范围。
- 自动提交申请。最后一步始终由用户确认。
- 验证码处理。
- 文件上传助手、云账号体系、云同步。
- 在服务端存储简历或档案。
- 大模型进入填表匹配主链路。大模型只出现在简历解析边界。

## 2. 架构与数据形状

先定数据形状，再写功能。

### 分层

| 层 | 职责 | 依赖 |
| --- | --- | --- |
| 边界 1 简历 | 文件 → 文本 → 结构化 ApplicantProfile | 文件解析、模型、Schema 校验 |
| 边界 2 页面 | DOM → FormField[] | Chrome content script |
| 纯函数核心 | matchFields → FillPlan | 无 Chrome、无 DOM、可离线测试 |
| 外壳 | popup 复核界面、content script 执行、撤销台账 FillRun | Chrome API |
| 存储 | chrome.storage.local | 无服务端 |

简历文件、网页 DOM、大模型输出都是外部无类型数据，只在边界处校验并解析成类型。内部逻辑信任类型（principle-boundary-discipline、principle-type-system-discipline）。

### 核心类型

- ApplicantProfile：学生身份、联系方式、家庭与监护人、教育经历、语言、奖项活动。
- ProfileField&lt;T&gt;：值、置信度、来源片段、状态（ok / needs_review / blank）。
- CanonicalFieldKey：规范化字段字典，例如学生中文名、英文姓、出生日期、证件号、邮箱、住址、父亲姓名。
- FormField：标签、类型、选项、必填、分组、定位路径。
- FieldMatch / FillPlan：匹配结果、置信度、执行动作、跳过字段。
- FillRun：本次写入的前后值，用于撤销。

## 3. 里程碑

### M0 侦察与脚手架（约 1 周）

先用实验回答两个经验问题，不靠猜。

- 收集 10–20 份真实或虚构的港校学生简历，测大模型抽取的字段准确率基线。
- 抓取 3–5 个目标申请门户的页面快照，测字段识别与匹配的可行性。
- 立脚手架：TypeScript、测试框架、fixtures 目录、可复跑的评测脚本。

退出标准：

- 一份可复跑的探查报告，含每字段准确率基线、首批目标门户清单、选定的解析方案。
- 脚手架与测试全绿。

依据：principle-build-the-lever、principle-foundational-thinking。

### M1 领域模型与字段字典（约 1 周）

- 定义 ApplicantProfile 与规范化字段字典 v0，含中英文同义词、值类型、约束。
- 字段覆盖：学生中英文姓名、性别、出生日期、证件、住址、电话邮箱、现读学校、年级、监护人信息、语言、奖项。
- 字典需覆盖 M0 抓取门户字段的 80% 以上。

退出标准：类型、校验器、单元测试齐全；字典经真实门户字段清单检验。

依据：principle-model-the-domain、principle-type-system-discipline。

### M2 简历到档案（核心功能 1，约 2 周）

管线：上传 PDF / DOCX → 抽取文本 → 模型按 JSON Schema 结构化输出 → 边界校验 → 每条值带来源片段与置信度 → 用户复核修改 → 保存。

反幻觉规则写进结构里：

- 没有来源片段的值不落地。
- 低置信度字段留空并标“待确认”，不猜。
- 日期、邮箱、电话、证件号做确定性校验。
- 多段教育经历、多个奖项用列表建模。
- 复核时的每次人工纠正都记录下来，变成评测语料。

退出标准：

- 标注语料上核心字段准确率 ≥ 95%，漏填率与错填率分开报告。
- 任何字段可追溯到原文。
- 重复上传同一份简历是幂等替换，不是追加。

依据：principle-prove-it-works、principle-make-operations-idempotent、principle-experience-first。

### M3 扫描与匹配引擎（核心功能 2 前半，约 1.5 周）

- scanForm 提取 FormField[]：依据 label、aria-label、aria-labelledby、placeholder、name、id、fieldset/legend 关联；支持 input、textarea、select、radio、checkbox、date。
- matchFields 用确定性规则、类型约束、置信度打分。
- 歧义字段不猜，标为“待选”。
- 这一层不引入大模型，可离线测试，保护隐私。

退出标准：在 M0 抓取的真实页面快照上，字段识别率与匹配准确率有实测数字；歧义字段零误填。测试直接调用真实函数并断言字面结果。

依据：principle-test-behavior-not-implementation、principle-boundary-discipline、principle-minimize-reader-load。

### M4 填写执行与插件界面（核心功能 2 后半，约 2 周）

- content script 执行 FillPlan：原生 value setter 加 input / change / blur 事件，兼容 React 与 Vue 受控组件。
- 默认跳过已有内容的字段。
- 写入记入 FillRun，支持撤销且不覆盖之后的人工修改。
- 永不自动提交。
- 界面流程：打开插件 → 识别到 X 个字段、可自动填 Y 个、需确认 Z 个 → 确认后填入 → 结果摘要与撤销。默认预览后一键填入，不静默写页面。

退出标准：

- 在 3–5 个目标门户的真实 Chrome 中端到端跑通。
- 姓名、证件、出生日期、邮箱、电话等关键字段错填率为 0。
- 撤销有效。
- 验证使用加载未打包扩展的 Playwright 脚本，直接驱动真实插件与页面，产出每站报告，作为发布门禁。

依据：principle-prove-it-works、principle-experience-first、principle-make-operations-idempotent。

### M5 站点适配与覆盖（约 1–2 周，之后持续迭代）

- 通用匹配器兜底；站点适配器注册表按域名或路径命中。
- iframe、Shadow DOM、自定义下拉、多页向导按目标站点逐个处理。
- 每次漏填或误填沉淀为别名规则或适配器规则，加一个回归夹具。
- 适配器按站点隔离，门户改版只影响对应适配器。

退出标准：明确的已支持站点清单，每站有实测填表成功率与已知限制。

依据：principle-encode-lessons-in-structure、principle-model-the-domain。

### M6 发布与反馈闭环（约 1 周）

- 发布 Chrome Web Store 或自发布。
- 权限保持 activeTab / scripting / storage。
- 隐私说明：本地存储；简历文本仅发往解析模型；可随时删除。
- 引导流程：传简历 → 复核档案 → 打开学校页面 → 填入 → 核对后自行提交。
- 门禁：任何提示词、字段字典、适配器改动，先跑 M2 解析评测与 M4 端到端评测，数字不回退才发布。

## 4. 验收指标汇总

| 阶段 | 指标 |
| --- | --- |
| M2 解析 | 核心字段准确率 ≥ 95%；漏填率与错填率分开报告；字段可溯源 |
| M3 匹配 | 目标页面字段识别率与匹配准确率有实测数字；歧义字段零误填 |
| M4 填表 | 3–5 个门户端到端通过；关键字段错填率为 0；撤销有效 |
| M5 覆盖 | 已支持站点清单；每站成功率与已知限制 |

## 5. 跨阶段取舍

- 不做账号体系、云端同步、自动提交、文件上传、验证码处理。
- 大模型只在简历解析边界；匹配保持确定性。
- 每个阶段以可测量数字收尾：M0–M2 证明解析质量，M3–M4 证明填表质量。
- 先预览后写入，人保留最终控制权。

## 6. 需要先定的决策

- 解析模型接入方式：建议 v1 用户自带 API Key 或开发期走本地代理，不自建存储简历的后端。
- 首批目标门户：3–5 个港校申请系统，按真实使用频率挑选。
- “自动填写”的程度：建议预览后一键填入，高置信度字段可默认全选，不静默写页面。

## 7. 总工期

约 8–10 周单人节奏。

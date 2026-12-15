# hk-school-applications

香港中小学申请助手：把学生简历解析为结构化档案，并在学校申请网页上辅助填写表格内容。

> 当前状态（2026-12-15）：M0–M6 已实现，v0.1.0 扩展可构建、打包并通过全部自动化门禁（类型检查、94 个单元/回归测试、简历解析评测、表单匹配评测、真实 Chromium E2E 137/137、发布包校验）。Chrome Web Store 提交、真实学校门户实测与真实大模型端点联调属于外部步骤，尚未执行，详见 [发布门禁](docs/release/release-gates.md)。

## 核心功能

1. **简历 → 结构化档案**：上传 PDF / DOCX / TXT / MD 或粘贴文本，解析为学生中英文姓名、出生日期、证件号、电话、邮箱、住址、现读学校、年级、监护人、语言、教育经历、奖项等字段；每个字段带原文依据与置信度，支持人工修改、确认与修正记录导出。默认使用本地规则解析（不联网），可选配置自己的 OpenAI 兼容模型（BYOK）进行大模型解析。
2. **申请网页辅助填表**：在申请网页打开扩展 → 扫描当前页面 → 查看“可自动填 / 需确认 / 多字段歧义 / 未匹配 / 跳过”预览 → 勾选并点击填入 → 核对页面后由用户手动提交。支持原生控件、开放 Shadow DOM 与站点适配器；可撤销，撤销不会覆盖之后的手动修改。

### 明确不做

- 不自动注册账号，不输入或保存网站账号密码。
- 不自动提交申请（永不点击提交按钮或触发 `submit`）。
- 不处理验证码，不提供文件上传助手。
- 无自有服务器、无云账号、无云同步、无统计埋点；简历不存服务端。
- 大模型不进入填表匹配主链路；匹配完全使用本地确定性规则，歧义字段不猜、不自动填。

## 快速开始

```sh
npm install
npm run gate               # 类型检查 + 测试 + 解析/匹配评测 + E2E + 打包校验
# 或分步执行：
npm test
npm run typecheck
npm run eval:resume
npm run eval:matching
npm run build:extension
npm run e2e
npm run package:extension
```

### 加载扩展到 Chrome / Chromium

1. 运行 `npm run build:extension`，产物在 `dist/extension/`；或运行 `npm run package:extension` 生成 `dist/hk-school-application-helper-v0.1.0.zip`（上架包，也解压后加载）。
2. 打开 `chrome://extensions`，开启右上角“开发者模式”，点击“加载已解压的扩展程序”，选择 `dist/extension`。
3. 打开任意申请网页 → 点击工具栏中的“香港中小学申请助手”：
   - **① 我的档案**：选择“本地规则解析”或“大模型解析”，上传简历文件或粘贴文本 → 解析 → 复核、修改、确认字段。
   - **② 扫描并填表**：点击“扫描当前页面” → 核对匹配结果与勾选项 → 点击“填入所选字段” → 在申请页面上核对内容，必要时点击“撤销本次填写” → 手动提交申请。
   - **隐私控制**：“删除本地档案”（二次确认）清除本机档案与修正记录；“清除配置”删除本机模型配置；“导出修正记录”可导出 JSON 修正记录用于离线复盘。

> 大模型解析为可选项：在“大模型解析”面板填写 OpenAI 兼容 Base URL、模型名称与 API Key 并保存，扩展会按所填 URL 的源请求可选主机权限。API Key 仅保存在本机 `chrome.storage.local`，简历文本只发送到该端点。默认的本地规则解析不产生网络请求。

### 本地交互原型 demo

`demo/index.html` 是零依赖静态页面，用虚构数据演示完整流程：上传简历 → 核对字段 → 打开模拟申请页 → 扫描预览 → 一键填入 → 撤销。直接用浏览器打开即可，无需构建或联网；解析与匹配为本地规则模拟，数据仅在页面内存中。可选静态服务器：

```sh
python3 -m http.server 8080   # 然后打开 http://127.0.0.1:8080/demo/
```

## 常用命令

| 命令 | 说明 |
| --- | --- |
| `npm run typecheck` | TypeScript 严格类型检查 |
| `npm test` | Vitest 单元与回归测试（领域、解析、匹配、填写、适配器、发布包） |
| `npm run eval:resume` | 评测真实规则解析器，生成 `reports/eval-resume.md` |
| `npm run eval:matching` | 评测 4 个虚构站点的扫描/匹配/安全门槛，生成 `reports/eval-matching.md` |
| `npm run build:extension` | 构建正式扩展 `dist/extension`（无 `host_permissions`） |
| `npm run e2e` | 在真实 Chromium 中加载扩展跑端到端，生成 `reports/e2e-report.md` |
| `npm run package:extension` | 构建、校验权限并生成自校验 ZIP `dist/hk-school-application-helper-v0.1.0.zip` |
| `npm run gate` | 依次执行 typecheck、test、eval:resume、eval:matching、e2e、package:extension |
| `npm run probe` | M0 历史基线：评测 `fixtures/predictions/` 静态预测与门户盘点，生成 `reports/probe-report.md` |
| `npm run probe:resume` / `npm run probe:portal` | 只运行 M0 预测基线或门户盘点部分 |

## 最新评测快照（2026-12-15）

| 评测 | 结果 | 证据 |
| --- | --- | --- |
| 简历解析（M2） | 7 份虚构语料、110 个期望字段：正确 110（100.0%）；核心字段 85/85（100.0%）；错填 0、漏填 0；溯源 110/110（100.0%）；门槛通过 | [reports/eval-resume.md](reports/eval-resume.md) |
| 表单匹配（M3/M5） | 4 个虚构站点、47 个期望字段：匹配 47/47（100.0%）；结构与 key 47/47（100.0%）；可填值精确率 40/40（100.0%）；歧义 1 个误填 0；全部安全计数为 0；门槛通过 | [reports/eval-matching.md](reports/eval-matching.md) |
| 真实浏览器 E2E（M4/M5/M6） | 真实 Chromium 加载 MV3 扩展：137/137 检查通过，覆盖 4 个虚构站点、Shadow DOM、覆盖已有值、撤销保留手动修改、修正记录导出、删除本地数据、永不提交 | [reports/e2e-report.md](reports/e2e-report.md) |
| 发布包 | MV3；权限严格为 `activeTab` / `scripting` / `storage`；无 `host_permissions`；ZIP 条目与 CRC 自校验 + 系统 `unzip -t` 通过 | `dist/hk-school-application-helper-v0.1.0.zip` |

所有评测夹具均为虚构数据，不包含真实未成年人信息；E2E 不访问真实学校网站，也不调用真实大模型接口。

## 文档导航

完整索引见 [docs/README.md](docs/README.md)，评测报告索引见 [reports/README.md](reports/README.md)。

- **产品与规划**：[开发路径](docs/product/development-path.md) · [M0 侦察记录](docs/product/m0-recon.md)
- **接入与验证**：[已支持站点](docs/guides/supported-sites.md) · [测试夹具说明](fixtures/README.md)
- **发布与合规**：[发布门禁与反馈闭环](docs/release/release-gates.md) · [隐私政策](docs/release/privacy-policy.md) · [上架文案与材料](docs/release/store-listing.md)
- **评测报告**：[解析](reports/eval-resume.md) · [匹配](reports/eval-matching.md) · [E2E](reports/e2e-report.md) · [M0 探查](reports/probe-report.md)

## 目录结构

```text
docs/
  README.md          文档总导航
  product/           产品范围、开发路径、M0 侦察记录
  guides/            站点覆盖与接入指南
  release/           发布门禁、隐私政策、上架文案
src/domain/          领域类型、字段字典、校验器、国籍、档案操作
src/resume/          PDF/DOCX/TXT/MD 文本抽取、本地规则抽取器、OpenAI 兼容抽取器、边界解析与校验
src/matching/        scanForm 表单扫描、确定性 matchFields、buildFillPlan
src/filling/         原生 setter 写入执行器与撤销（保留手动修改）
src/adapters/        站点适配器类型、注册表与虚构站点规则
src/extension/       MV3 manifest、service worker、content script、popup、local storage、协议、修正导出
src/probe/           解析/匹配评测指标与门户盘点（纯函数）
scripts/             probe、eval-resume、eval-matching、build-extension、e2e-extension、package-extension
fixtures/            虚构测试数据（结构见 fixtures/README.md）
  resumes/           7 份虚构简历
  portals/           4 个虚构申请门户快照
  predictions/       M0 静态预测基线
reports/             脚本生成的评测与 E2E 报告（索引见 reports/README.md）
demo/                零依赖本地交互原型（虚构数据）
tests/               Vitest 行为测试、回归夹具测试与发布包校验
```

## 隐私与安全边界

- 本地存储键：`hksa.profile.v1`（档案）、`hksa.corrections.v1`（人工修正，最多 200 条）、`hksa.llmConfig.v1`（可选模型配置与 API Key）。详见 [隐私政策](docs/release/privacy-policy.md)。
- 正式 manifest 权限仅 `activeTab`、`scripting`、`storage`；`optional_host_permissions` 只在用户保存模型配置时按所填端点源请求；正式构建与安装包无 `host_permissions`。
- 扩展不加载远程代码；模型输出仅作为 JSON 数据解析并经过字段字典、校验与原文来源检查。
- 公开仓库只使用虚构或不可逆匿名化数据，禁止提交真实未成年人或家长个人信息。

## 尚未覆盖 / 需要外部完成

- Chrome Web Store 项目创建、图标/截图等商店素材准备、提交与审核（文案草稿见 [上架文案](docs/release/store-listing.md)）。
- 真实学校申请门户的页面快照、站点适配器、回归夹具与真实页面端到端验证（当前 3 个适配器只针对虚构夹具；另不支持 iframe 内表单、非原生自定义下拉与多页向导自动化）。
- 使用真实 OpenAI 兼容端点与 API Key 的大模型解析人工验收（自动化仅覆盖本地规则解析与抽取器单测模拟）。
- 扩充更多匿名化简历与门户语料到 M0 规划的 10–20 份规模。

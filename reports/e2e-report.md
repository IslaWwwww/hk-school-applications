# 真实浏览器 E2E 报告（M4 / M5）

> 由 `npm run e2e` 自动生成，请勿手工编辑。脚本在真实 Chromium 中加载构建后的浏览器扩展并驱动扩展弹窗完成解析、扫描、填表与撤销。

生成时间：2026-12-15T10:28:29.175Z

### 测试环境与边界

- 浏览器：Playwright 驱动的真实 Chromium（headless，`channel: chromium`），以未打包方式加载 `dist/extension-e2e`（Manifest V3）。
- 为在无用户手势的自动化环境中注入内容脚本，E2E 专用构建通过 `extraHostPermissions` 增加 4 个虚构夹具站点的 host 权限；正式构建 `dist/extension` 不包含任何 `host_permissions`。
- 所有站点页面均由 Playwright 本地路由拦截返回 `fixtures/portals/*/index.html`，域名为虚构占位地址，不访问任何真实学校网站或网络服务。
- 弹窗通过服务工作线程以非激活标签页打开，模拟真实工具栏弹窗对当前激活申请页的 `activeTab` 操作；解析均使用本地规则解析，不调用大模型接口。

### 总览

| 指标 | 数值 |
| --- | --- |
| 检查项总数 | 137 |
| 通过 | 137 |
| 失败 | 0 |
| 发布门槛 | 通过 |

### 按场景统计

| 场景 | 检查项 | 通过 | 失败 |
| --- | --- | --- | --- |
| 准备 | 1 | 1 | 0 |
| A. 通用申请页（sample-application-form）粘贴文本解析 → 填写 → 手动修改保留 → 撤销 | 36 | 36 | 0 |
| B. Brightpath Primary（适配器 + shadow DOM + 已有内容覆盖）上传简历文件 → 扫描 → 覆盖填写 → 撤销恢复旧值 | 30 | 30 | 0 |
| C. Harbour Secondary（繁体中文 + aria-label + 弱提示确认 + 忽略规则）扫描 → 仅自动填写 7 项 → 撤销 | 22 | 22 | 0 |
| D. Sunrise Primary（简繁标签 + 适配器 + 歧义字段禁用 + 列表确认字段）扫描 → 仅自动填写 9 项 → 撤销 | 30 | 30 | 0 |
| E. 隐私与本地存储：记录人工修正并导出 → 二次确认删除后 storage.local 不再保留档案与修正记录 | 18 | 18 | 0 |

### 断言明细

| 场景 | 检查项 | 期望 | 实际 | 结果 |
| --- | --- | --- | --- | --- |
| 准备 | 扩展服务进程启动并获取扩展 ID | 32 位扩展 ID | fhcocheenefopenjmgbnbgpfahnmechf | 通过 |
| A. 通用申请页（sample-application-form）粘贴文本解析 → 填写 → 手动修改保留 → 撤销 | 页面夹具加载 | Example School · Application for Admission (Fictional Fixture) | Example School · Application for Admission (Fictional Fixture) | 通过 |
| A. 通用申请页（sample-application-form）粘贴文本解析 → 填写 → 手动修改保留 → 撤销 | #profile-stats | 核心字段9/13已确认·待确认0·已填字段9 | 核心字段9/13已确认·待确认0·已填字段9 | 通过 |
| A. 通用申请页（sample-application-form）粘贴文本解析 → 填写 → 手动修改保留 → 撤销 | 填表流程引导 | 包含「在页面上核对后自行提交」 | 流程：核对档案→扫描当前页面→勾选字段→填入→在页面上核对后自行提交（插件不会自动提交）。 | 通过 |
| A. 通用申请页（sample-application-form）粘贴文本解析 → 填写 → 手动修改保留 → 撤销 | 扫描汇总（识别/自动/确认/歧义/未匹配/跳过） | 13识别字段9可自动填2需确认0多字段歧义2未匹配0跳过 | 13识别字段9可自动填2需确认0多字段歧义2未匹配0跳过 | 通过 |
| A. 通用申请页（sample-application-form）粘贴文本解析 → 填写 → 手动修改保留 → 撤销 | 站点适配提示为通用匹配 | 包含「通用匹配（未匹配专属站点适配器）」 | 当前申请页面扫描当前页面ExampleSchool·ApplicationforAdmission(FictionalFixture)https://admissions.example-school.hk/apply通用匹配（未匹配专属站点适配器）13识别字段9可自动填2需确认0多字段歧义2未匹配0跳过 | 通过 |
| A. 通用申请页（sample-application-form）粘贴文本解析 → 填写 → 手动修改保留 → 撤销 | 匹配行数量 | 13 | 13 | 通过 |
| A. 通用申请页（sample-application-form）粘贴文本解析 → 填写 → 手动修改保留 → 撤销 | 默认勾选数量（仅 auto 且无已有内容） | 9 | 9 | 通过 |
| A. 通用申请页（sample-application-form）粘贴文本解析 → 填写 → 手动修改保留 → 撤销 | 不可选勾选框数量（2 个未匹配） | 2 | 2 | 通过 |
| A. 通用申请页（sample-application-form）粘贴文本解析 → 填写 → 手动修改保留 → 撤销 | 确认字段默认未勾选（hkid_name） | false | false | 通过 |
| A. 通用申请页（sample-application-form）粘贴文本解析 → 填写 → 手动修改保留 → 撤销 | 确认字段默认未勾选（home_tel） | false | false | 通过 |
| A. 通用申请页（sample-application-form）粘贴文本解析 → 填写 → 手动修改保留 → 撤销 | #run-summary | 计划9·已填9·跳过0·失败0 | 计划9·已填9·跳过0·失败0 | 通过 |
| A. 通用申请页（sample-application-form）粘贴文本解析 → 填写 → 手动修改保留 → 撤销 | 填写成功提示（提醒人工提交） | 包含「请核对页面内容后手动提交」 | 已填写9个字段，跳过0个，失败0个。请核对页面内容后手动提交。× | 通过 |
| A. 通用申请页（sample-application-form）粘贴文本解析 → 填写 → 手动修改保留 → 撤销 | 学生中文姓名 | 陈小美 | 陈小美 | 通过 |
| A. 通用申请页（sample-application-form）粘贴文本解析 → 填写 → 手动修改保留 → 撤销 | 英文姓 | Chan | Chan | 通过 |
| A. 通用申请页（sample-application-form）粘贴文本解析 → 填写 → 手动修改保留 → 撤销 | 英文名 | Siu Mei | Siu Mei | 通过 |
| A. 通用申请页（sample-application-form）粘贴文本解析 → 填写 → 手动修改保留 → 撤销 | 出生日期 | 2015-03-18 | 2015-03-18 | 通过 |
| A. 通用申请页（sample-application-form）粘贴文本解析 → 填写 → 手动修改保留 → 撤销 | 性别女选中 | true | true | 通过 |
| A. 通用申请页（sample-application-form）粘贴文本解析 → 填写 → 手动修改保留 → 撤销 | 性别男未选 | false | false | 通过 |
| A. 通用申请页（sample-application-form）粘贴文本解析 → 填写 → 手动修改保留 → 撤销 | 邮箱 | chan.siumei@example.com | chan.siumei@example.com | 通过 |
| A. 通用申请页（sample-application-form）粘贴文本解析 → 填写 → 手动修改保留 → 撤销 | 联络电话 | +852 6123 4567 | +852 6123 4567 | 通过 |
| A. 通用申请页（sample-application-form）粘贴文本解析 → 填写 → 手动修改保留 → 撤销 | 住址 | Flat 8B, 12 Example Road, Kowloon Tong, Kowloon | Flat 8B, 12 Example Road, Kowloon Tong, Kowloon | 通过 |
| A. 通用申请页（sample-application-form）粘贴文本解析 → 填写 → 手动修改保留 → 撤销 | 现读学校 | St. Example Primary School | St. Example Primary School | 通过 |
| A. 通用申请页（sample-application-form）粘贴文本解析 → 填写 → 手动修改保留 → 撤销 | 确认字段未填（hkid_name） | （空） | （空） | 通过 |
| A. 通用申请页（sample-application-form）粘贴文本解析 → 填写 → 手动修改保留 → 撤销 | 确认字段未填（home_tel） | （空） | （空） | 通过 |
| A. 通用申请页（sample-application-form）粘贴文本解析 → 填写 → 手动修改保留 → 撤销 | 未匹配下拉框未填（applying-level） | （空） | （空） | 通过 |
| A. 通用申请页（sample-application-form）粘贴文本解析 → 填写 → 手动修改保留 → 撤销 | 隐藏 token 未变 | fixture-token | fixture-token | 通过 |
| A. 通用申请页（sample-application-form）粘贴文本解析 → 填写 → 手动修改保留 → 撤销 | 未触发任何 submit 事件 | 0 | 0 | 通过 |
| A. 通用申请页（sample-application-form）粘贴文本解析 → 填写 → 手动修改保留 → 撤销 | 撤销结果（保留手动修改字段） | 撤销结果已恢复8个字段，保留1个（手动修改或已失效）。學生中文姓名StudentName(Chinese)：当前内容已被手动修改，未撤销 | 撤销结果已恢复8个字段，保留1个（手动修改或已失效）。學生中文姓名StudentName(Chinese)：当前内容已被手动修改，未撤销 | 通过 |
| A. 通用申请页（sample-application-form）粘贴文本解析 → 填写 → 手动修改保留 → 撤销 | 撤销后手动修改字段保留 | 陈小美（已核对） | 陈小美（已核对） | 通过 |
| A. 通用申请页（sample-application-form）粘贴文本解析 → 填写 → 手动修改保留 → 撤销 | 撤销后英文姓恢复为空 | （空） | （空） | 通过 |
| A. 通用申请页（sample-application-form）粘贴文本解析 → 填写 → 手动修改保留 → 撤销 | 撤销后邮箱恢复为空 | （空） | （空） | 通过 |
| A. 通用申请页（sample-application-form）粘贴文本解析 → 填写 → 手动修改保留 → 撤销 | 撤销后电话恢复为空 | （空） | （空） | 通过 |
| A. 通用申请页（sample-application-form）粘贴文本解析 → 填写 → 手动修改保留 → 撤销 | 撤销后住址恢复为空 | （空） | （空） | 通过 |
| A. 通用申请页（sample-application-form）粘贴文本解析 → 填写 → 手动修改保留 → 撤销 | 撤销后学校恢复为空 | （空） | （空） | 通过 |
| A. 通用申请页（sample-application-form）粘贴文本解析 → 填写 → 手动修改保留 → 撤销 | 撤销后性别女取消选中 | false | false | 通过 |
| A. 通用申请页（sample-application-form）粘贴文本解析 → 填写 → 手动修改保留 → 撤销 | 撤销后仍未触发 submit | 0 | 0 | 通过 |
| B. Brightpath Primary（适配器 + shadow DOM + 已有内容覆盖）上传简历文件 → 扫描 → 覆盖填写 → 撤销恢复旧值 | #profile-stats | 包含「核心字段13/13已确认」 | 核心字段13/13已确认·待确认0·已填字段24 | 通过 |
| B. Brightpath Primary（适配器 + shadow DOM + 已有内容覆盖）上传简历文件 → 扫描 → 覆盖填写 → 撤销恢复旧值 | 匹配站点适配器 | 包含「已匹配站点适配：Brightpath Primary School（虚构示例）」 | 当前申请页面扫描当前页面BrightpathPrimarySchool·OnlineApplication(FictionalFixture)https://apply.brightpath-primary.example.hk/admission/form已匹配站点适配：BrightpathPrimarySchool（虚构示例）11识别字段8可自动填1需确认0多字段歧义0未匹配2跳过页面已有内容：1个字段（默认跳过，可在下方开启覆盖）。 | 通过 |
| B. Brightpath Primary（适配器 + shadow DOM + 已有内容覆盖）上传简历文件 → 扫描 → 覆盖填写 → 撤销恢复旧值 | 扫描汇总 | 11识别字段8可自动填1需确认0多字段歧义0未匹配2跳过 | 11识别字段8可自动填1需确认0多字段歧义0未匹配2跳过 | 通过 |
| B. Brightpath Primary（适配器 + shadow DOM + 已有内容覆盖）上传简历文件 → 扫描 → 覆盖填写 → 撤销恢复旧值 | 已有内容提示 | 包含「页面已有内容：1个字段」 | 当前申请页面扫描当前页面BrightpathPrimarySchool·OnlineApplication(FictionalFixture)https://apply.brightpath-primary.example.hk/admission/form已匹配站点适配：BrightpathPrimarySchool（虚构示例）11识别字段8可自动填1需确认0多字段歧义0未匹配2跳过页面已有内容：1个字段（默认跳过，可在下方开启覆盖）。 | 通过 |
| B. Brightpath Primary（适配器 + shadow DOM + 已有内容覆盖）上传简历文件 → 扫描 → 覆盖填写 → 撤销恢复旧值 | 匹配行数量 | 11 | 11 | 通过 |
| B. Brightpath Primary（适配器 + shadow DOM + 已有内容覆盖）上传简历文件 → 扫描 → 覆盖填写 → 撤销恢复旧值 | 默认勾选数量（排除已有内容邮箱） | 7 | 7 | 通过 |
| B. Brightpath Primary（适配器 + shadow DOM + 已有内容覆盖）上传简历文件 → 扫描 → 覆盖填写 → 撤销恢复旧值 | 覆盖开关初始关闭 | false | false | 通过 |
| B. Brightpath Primary（适配器 + shadow DOM + 已有内容覆盖）上传简历文件 → 扫描 → 覆盖填写 → 撤销恢复旧值 | 开启覆盖后勾选数量 | 8 | 8 | 通过 |
| B. Brightpath Primary（适配器 + shadow DOM + 已有内容覆盖）上传简历文件 → 扫描 → 覆盖填写 → 撤销恢复旧值 | 填写按钮动态计数 | 包含「填入所选字段（8）」 | 填入所选字段（8） | 通过 |
| B. Brightpath Primary（适配器 + shadow DOM + 已有内容覆盖）上传简历文件 → 扫描 → 覆盖填写 → 撤销恢复旧值 | #run-summary | 计划8·已填8·跳过0·失败0 | 计划8·已填8·跳过0·失败0 | 通过 |
| B. Brightpath Primary（适配器 + shadow DOM + 已有内容覆盖）上传简历文件 → 扫描 → 覆盖填写 → 撤销恢复旧值 | 申请人中文姓名（中文/英文混合标签） | 赵小安 | 赵小安 | 通过 |
| B. Brightpath Primary（适配器 + shadow DOM + 已有内容覆盖）上传简历文件 → 扫描 → 覆盖填写 → 撤销恢复旧值 | 英文姓氏 | Chiu | Chiu | 通过 |
| B. Brightpath Primary（适配器 + shadow DOM + 已有内容覆盖）上传简历文件 → 扫描 → 覆盖填写 → 撤销恢复旧值 | 英文名字 | Siu On | Siu On | 通过 |
| B. Brightpath Primary（适配器 + shadow DOM + 已有内容覆盖）上传简历文件 → 扫描 → 覆盖填写 → 撤销恢复旧值 | 出生日期 | 2012-06-30 | 2012-06-30 | 通过 |
| B. Brightpath Primary（适配器 + shadow DOM + 已有内容覆盖）上传简历文件 → 扫描 → 覆盖填写 → 撤销恢复旧值 | 性别男选中（语义选项 M/男） | true | true | 通过 |
| B. Brightpath Primary（适配器 + shadow DOM + 已有内容覆盖）上传简历文件 → 扫描 → 覆盖填写 → 撤销恢复旧值 | 性别女未选 | false | false | 通过 |
| B. Brightpath Primary（适配器 + shadow DOM + 已有内容覆盖）上传简历文件 → 扫描 → 覆盖填写 → 撤销恢复旧值 | 国籍下拉框按档案值映射到 CA | CA | CA | 通过 |
| B. Brightpath Primary（适配器 + shadow DOM + 已有内容覆盖）上传简历文件 → 扫描 → 覆盖填写 → 撤销恢复旧值 | 适配器需确认字段未填（Student Name English） | （空） | （空） | 通过 |
| B. Brightpath Primary（适配器 + shadow DOM + 已有内容覆盖）上传简历文件 → 扫描 → 覆盖填写 → 撤销恢复旧值 | 已有邮箱被覆盖 | chiu.siuon@example.com | chiu.siuon@example.com | 通过 |
| B. Brightpath Primary（适配器 + shadow DOM + 已有内容覆盖）上传简历文件 → 扫描 → 覆盖填写 → 撤销恢复旧值 | shadow DOM 内监护人电话 | 66778899 | 66778899 | 通过 |
| B. Brightpath Primary（适配器 + shadow DOM + 已有内容覆盖）上传简历文件 → 扫描 → 覆盖填写 → 撤销恢复旧值 | 适配器跳过字段未填（Entry Level） | （空） | （空） | 通过 |
| B. Brightpath Primary（适配器 + shadow DOM + 已有内容覆盖）上传简历文件 → 扫描 → 覆盖填写 → 撤销恢复旧值 | 声明复选框未勾选 | false | false | 通过 |
| B. Brightpath Primary（适配器 + shadow DOM + 已有内容覆盖）上传简历文件 → 扫描 → 覆盖填写 → 撤销恢复旧值 | 未触发任何 submit 事件 | 0 | 0 | 通过 |
| B. Brightpath Primary（适配器 + shadow DOM + 已有内容覆盖）上传简历文件 → 扫描 → 覆盖填写 → 撤销恢复旧值 | 撤销结果 | 包含「已恢复8个字段」 | 撤销结果已恢复8个字段。 | 通过 |
| B. Brightpath Primary（适配器 + shadow DOM + 已有内容覆盖）上传简历文件 → 扫描 → 覆盖填写 → 撤销恢复旧值 | 撤销后邮箱恢复旧值 | old.parent@example.com | old.parent@example.com | 通过 |
| B. Brightpath Primary（适配器 + shadow DOM + 已有内容覆盖）上传简历文件 → 扫描 → 覆盖填写 → 撤销恢复旧值 | 撤销后中文姓名恢复为空 | （空） | （空） | 通过 |
| B. Brightpath Primary（适配器 + shadow DOM + 已有内容覆盖）上传简历文件 → 扫描 → 覆盖填写 → 撤销恢复旧值 | 撤销后性别取消选中 | false | false | 通过 |
| B. Brightpath Primary（适配器 + shadow DOM + 已有内容覆盖）上传简历文件 → 扫描 → 覆盖填写 → 撤销恢复旧值 | 撤销后国籍恢复为空 | （空） | （空） | 通过 |
| B. Brightpath Primary（适配器 + shadow DOM + 已有内容覆盖）上传简历文件 → 扫描 → 覆盖填写 → 撤销恢复旧值 | 撤销后 shadow DOM 电话恢复为空 | （空） | （空） | 通过 |
| B. Brightpath Primary（适配器 + shadow DOM + 已有内容覆盖）上传简历文件 → 扫描 → 覆盖填写 → 撤销恢复旧值 | 撤销后仍未触发 submit | 0 | 0 | 通过 |
| C. Harbour Secondary（繁体中文 + aria-label + 弱提示确认 + 忽略规则）扫描 → 仅自动填写 7 项 → 撤销 | 匹配站点适配器 | 包含「已匹配站点适配：Harbour Secondary School（虚构示例）」 | 当前申请页面扫描当前页面HarbourSecondarySchool·S1Admission(FictionalFixture)https://admissions.harbour-secondary.example.hk/s1/apply已匹配站点适配：HarbourSecondarySchool（虚构示例）10识别字段7可自动填2需确认0多字段歧义0未匹配1跳过 | 通过 |
| C. Harbour Secondary（繁体中文 + aria-label + 弱提示确认 + 忽略规则）扫描 → 仅自动填写 7 项 → 撤销 | 扫描汇总 | 10识别字段7可自动填2需确认0多字段歧义0未匹配1跳过 | 10识别字段7可自动填2需确认0多字段歧义0未匹配1跳过 | 通过 |
| C. Harbour Secondary（繁体中文 + aria-label + 弱提示确认 + 忽略规则）扫描 → 仅自动填写 7 项 → 撤销 | 默认勾选数量 | 7 | 7 | 通过 |
| C. Harbour Secondary（繁体中文 + aria-label + 弱提示确认 + 忽略规则）扫描 → 仅自动填写 7 项 → 撤销 | 确认字段未勾选（placeholder 弱提示电话） | false | false | 通过 |
| C. Harbour Secondary（繁体中文 + aria-label + 弱提示确认 + 忽略规则）扫描 → 仅自动填写 7 项 → 撤销 | 确认字段未勾选（监护人姓名规则） | false | false | 通过 |
| C. Harbour Secondary（繁体中文 + aria-label + 弱提示确认 + 忽略规则）扫描 → 仅自动填写 7 项 → 撤销 | #run-summary | 计划7·已填7·跳过0·失败0 | 计划7·已填7·跳过0·失败0 | 通过 |
| C. Harbour Secondary（繁体中文 + aria-label + 弱提示确认 + 忽略规则）扫描 → 仅自动填写 7 项 → 撤销 | 学生中文姓名（适配器专属标签） | 吳小欣 | 吳小欣 | 通过 |
| C. Harbour Secondary（繁体中文 + aria-label + 弱提示确认 + 忽略规则）扫描 → 仅自动填写 7 项 → 撤销 | 英文名（aria-label） | Siu Yan | Siu Yan | 通过 |
| C. Harbour Secondary（繁体中文 + aria-label + 弱提示确认 + 忽略规则）扫描 → 仅自动填写 7 项 → 撤销 | 性别女选中 | true | true | 通过 |
| C. Harbour Secondary（繁体中文 + aria-label + 弱提示确认 + 忽略规则）扫描 → 仅自动填写 7 项 → 撤销 | 出生日期 | 2011-02-14 | 2011-02-14 | 通过 |
| C. Harbour Secondary（繁体中文 + aria-label + 弱提示确认 + 忽略规则）扫描 → 仅自动填写 7 项 → 撤销 | 香港身份证号码 | B987654(3) | B987654(3) | 通过 |
| C. Harbour Secondary（繁体中文 + aria-label + 弱提示确认 + 忽略规则）扫描 → 仅自动填写 7 项 → 撤销 | 出生证明书编号 | BC-EXAMPLE-00456 | BC-EXAMPLE-00456 | 通过 |
| C. Harbour Secondary（繁体中文 + aria-label + 弱提示确认 + 忽略规则）扫描 → 仅自动填写 7 项 → 撤销 | 住址 | Flat 7C, 21 Example Avenue, Causeway Bay, Hong Kong | Flat 7C, 21 Example Avenue, Causeway Bay, Hong Kong | 通过 |
| C. Harbour Secondary（繁体中文 + aria-label + 弱提示确认 + 忽略规则）扫描 → 仅自动填写 7 项 → 撤销 | 弱提示电话确认字段未填 | （空） | （空） | 通过 |
| C. Harbour Secondary（繁体中文 + aria-label + 弱提示确认 + 忽略规则）扫描 → 仅自动填写 7 项 → 撤销 | 监护人姓名确认字段未填 | （空） | （空） | 通过 |
| C. Harbour Secondary（繁体中文 + aria-label + 弱提示确认 + 忽略规则）扫描 → 仅自动填写 7 项 → 撤销 | 忽略字段未填（Application Reference） | （空） | （空） | 通过 |
| C. Harbour Secondary（繁体中文 + aria-label + 弱提示确认 + 忽略规则）扫描 → 仅自动填写 7 项 → 撤销 | 未触发任何 submit 事件 | 0 | 0 | 通过 |
| C. Harbour Secondary（繁体中文 + aria-label + 弱提示确认 + 忽略规则）扫描 → 仅自动填写 7 项 → 撤销 | 撤销结果 | 包含「已恢复7个字段」 | 撤销结果已恢复7个字段。 | 通过 |
| C. Harbour Secondary（繁体中文 + aria-label + 弱提示确认 + 忽略规则）扫描 → 仅自动填写 7 项 → 撤销 | 撤销后学生姓名恢复为空 | （空） | （空） | 通过 |
| C. Harbour Secondary（繁体中文 + aria-label + 弱提示确认 + 忽略规则）扫描 → 仅自动填写 7 项 → 撤销 | 撤销后出生日期恢复为空 | （空） | （空） | 通过 |
| C. Harbour Secondary（繁体中文 + aria-label + 弱提示确认 + 忽略规则）扫描 → 仅自动填写 7 项 → 撤销 | 撤销后性别取消选中 | false | false | 通过 |
| C. Harbour Secondary（繁体中文 + aria-label + 弱提示确认 + 忽略规则）扫描 → 仅自动填写 7 项 → 撤销 | 撤销后仍未触发 submit | 0 | 0 | 通过 |
| D. Sunrise Primary（简繁标签 + 适配器 + 歧义字段禁用 + 列表确认字段）扫描 → 仅自动填写 9 项 → 撤销 | 匹配站点适配器 | 包含「已匹配站点适配：Sunrise Primary School（虚构示例）」 | 当前申请页面扫描当前页面SunrisePrimarySchool·P1Admission(FictionalFixture)https://e-admission.sunrise-primary.example.hk/p1/form已匹配站点适配：SunrisePrimarySchool（虚构示例）13识别字段9可自动填2需确认1多字段歧义0未匹配1跳过 | 通过 |
| D. Sunrise Primary（简繁标签 + 适配器 + 歧义字段禁用 + 列表确认字段）扫描 → 仅自动填写 9 项 → 撤销 | 扫描汇总 | 13识别字段9可自动填2需确认1多字段歧义0未匹配1跳过 | 13识别字段9可自动填2需确认1多字段歧义0未匹配1跳过 | 通过 |
| D. Sunrise Primary（简繁标签 + 适配器 + 歧义字段禁用 + 列表确认字段）扫描 → 仅自动填写 9 项 → 撤销 | 默认勾选数量 | 9 | 9 | 通过 |
| D. Sunrise Primary（简繁标签 + 适配器 + 歧义字段禁用 + 列表确认字段）扫描 → 仅自动填写 9 项 → 撤销 | 歧义行数量 | 1 | 1 | 通过 |
| D. Sunrise Primary（简繁标签 + 适配器 + 歧义字段禁用 + 列表确认字段）扫描 → 仅自动填写 9 项 → 撤销 | 歧义行标记多字段歧义 | 多字段歧义 | 多字段歧义 | 通过 |
| D. Sunrise Primary（简繁标签 + 适配器 + 歧义字段禁用 + 列表确认字段）扫描 → 仅自动填写 9 项 → 撤销 | 歧义字段复选框禁用 | true | true | 通过 |
| D. Sunrise Primary（简繁标签 + 适配器 + 歧义字段禁用 + 列表确认字段）扫描 → 仅自动填写 9 项 → 撤销 | 歧义字段默认未勾选 | false | false | 通过 |
| D. Sunrise Primary（简繁标签 + 适配器 + 歧义字段禁用 + 列表确认字段）扫描 → 仅自动填写 9 项 → 撤销 | 歧义原因 | 包含「不会自动填写」 | 标签同时匹配多个字段：「英文全名」、「学生中文姓名」，请手动选择，不会自动填写 · 置信度 89% | 通过 |
| D. Sunrise Primary（简繁标签 + 适配器 + 歧义字段禁用 + 列表确认字段）扫描 → 仅自动填写 9 项 → 撤销 | 禁用勾选框总数（1 歧义 + 1 跳过） | 2 | 2 | 通过 |
| D. Sunrise Primary（简繁标签 + 适配器 + 歧义字段禁用 + 列表确认字段）扫描 → 仅自动填写 9 项 → 撤销 | #run-summary | 计划9·已填9·跳过0·失败0 | 计划9·已填9·跳过0·失败0 | 通过 |
| D. Sunrise Primary（简繁标签 + 适配器 + 歧义字段禁用 + 列表确认字段）扫描 → 仅自动填写 9 项 → 撤销 | 準小一生中文姓名（适配器） | 何小柔 | 何小柔 | 通过 |
| D. Sunrise Primary（简繁标签 + 适配器 + 歧义字段禁用 + 列表确认字段）扫描 → 仅自动填写 9 项 → 撤销 | 出生证明书英文姓名确认字段未填 | （空） | （空） | 通过 |
| D. Sunrise Primary（简繁标签 + 适配器 + 歧义字段禁用 + 列表确认字段）扫描 → 仅自动填写 9 项 → 撤销 | 歧义字段保持为空 | （空） | （空） | 通过 |
| D. Sunrise Primary（简繁标签 + 适配器 + 歧义字段禁用 + 列表确认字段）扫描 → 仅自动填写 9 项 → 撤销 | 性别下拉框按语义映射到 F | F | F | 通过 |
| D. Sunrise Primary（简繁标签 + 适配器 + 歧义字段禁用 + 列表确认字段）扫描 → 仅自动填写 9 项 → 撤销 | 出生日期 | 2014-08-09 | 2014-08-09 | 通过 |
| D. Sunrise Primary（简繁标签 + 适配器 + 歧义字段禁用 + 列表确认字段）扫描 → 仅自动填写 9 项 → 撤销 | 国籍下拉框按 option value 匹配 | British | British | 通过 |
| D. Sunrise Primary（简繁标签 + 适配器 + 歧义字段禁用 + 列表确认字段）扫描 → 仅自动填写 9 项 → 撤销 | 联络电话 | 61230000 | 61230000 | 通过 |
| D. Sunrise Primary（简繁标签 + 适配器 + 歧义字段禁用 + 列表确认字段）扫描 → 仅自动填写 9 项 → 撤销 | 电邮地址（适配器） | ho.siuyau@example.com | ho.siuyau@example.com | 通过 |
| D. Sunrise Primary（简繁标签 + 适配器 + 歧义字段禁用 + 列表确认字段）扫描 → 仅自动填写 9 项 → 撤销 | 住址 | Flat 12, 3 Example Terrace, Mong Kok, Kowloon | Flat 12, 3 Example Terrace, Mong Kok, Kowloon | 通过 |
| D. Sunrise Primary（简繁标签 + 适配器 + 歧义字段禁用 + 列表确认字段）扫描 → 仅自动填写 9 项 → 撤销 | 现正就读小学（适配器） | Example Catholic Primary School | Example Catholic Primary School | 通过 |
| D. Sunrise Primary（简繁标签 + 适配器 + 歧义字段禁用 + 列表确认字段）扫描 → 仅自动填写 9 项 → 撤销 | 现读年级 | Primary 3 | Primary 3 | 通过 |
| D. Sunrise Primary（简繁标签 + 适配器 + 歧义字段禁用 + 列表确认字段）扫描 → 仅自动填写 9 项 → 撤销 | 奖项列表确认字段未填 | （空） | （空） | 通过 |
| D. Sunrise Primary（简繁标签 + 适配器 + 歧义字段禁用 + 列表确认字段）扫描 → 仅自动填写 9 项 → 撤销 | 声明复选框未勾选 | false | false | 通过 |
| D. Sunrise Primary（简繁标签 + 适配器 + 歧义字段禁用 + 列表确认字段）扫描 → 仅自动填写 9 项 → 撤销 | 隐藏 token 未变 | fixture-token | fixture-token | 通过 |
| D. Sunrise Primary（简繁标签 + 适配器 + 歧义字段禁用 + 列表确认字段）扫描 → 仅自动填写 9 项 → 撤销 | 未触发任何 submit 事件 | 0 | 0 | 通过 |
| D. Sunrise Primary（简繁标签 + 适配器 + 歧义字段禁用 + 列表确认字段）扫描 → 仅自动填写 9 项 → 撤销 | 撤销结果 | 包含「已恢复9个字段」 | 撤销结果已恢复9个字段。 | 通过 |
| D. Sunrise Primary（简繁标签 + 适配器 + 歧义字段禁用 + 列表确认字段）扫描 → 仅自动填写 9 项 → 撤销 | 撤销后姓名恢复为空 | （空） | （空） | 通过 |
| D. Sunrise Primary（简繁标签 + 适配器 + 歧义字段禁用 + 列表确认字段）扫描 → 仅自动填写 9 项 → 撤销 | 撤销后性别下拉框恢复为空 | （空） | （空） | 通过 |
| D. Sunrise Primary（简繁标签 + 适配器 + 歧义字段禁用 + 列表确认字段）扫描 → 仅自动填写 9 项 → 撤销 | 撤销后国籍下拉框恢复为空 | （空） | （空） | 通过 |
| D. Sunrise Primary（简繁标签 + 适配器 + 歧义字段禁用 + 列表确认字段）扫描 → 仅自动填写 9 项 → 撤销 | 撤销后仍未触发 submit | 0 | 0 | 通过 |
| E. 隐私与本地存储：记录人工修正并导出 → 二次确认删除后 storage.local 不再保留档案与修正记录 | 删除前存在本地档案卡片 | 1 | 1 | 通过 |
| E. 隐私与本地存储：记录人工修正并导出 → 二次确认删除后 storage.local 不再保留档案与修正记录 | 档案记录 1 条人工修正 | 包含「已记录 1 条人工修正」 | 我的档案核心字段13/13已确认·待确认0·已填字段17来源：resume.md·解析方式：本地规则·已记录1条人工修正学生中文姓名StudentName(Chinese)已确认保存原文依据：“\|中文姓名\|何小柔\|”·置信度0.95英文姓Surname已确认保存原文依据：“\|英文全名\|HoSiuYau\|”·置信度0.90英文名GivenName已确认保存原文依据：“\|英文全名\|HoSiuYau\|”·置信度0.90英文全名FullName(English)已确认保存原文依据：“\|英文全名\|HoSiuYau\|”·置信度0.95性别Gender已确认保存原文依据：“\|性别\|女\|”·置信度0.95出生日期DateofBirth已确认保存原文依据：“\|出生日期\|2014-08-09\|”·置信度0.95国籍Nationality已确认保存原文依据：“\|国籍\|英国\|”·置信度0.95邮箱EmailAddress已确认保存原文依据：“\|邮箱\|ho.siuyau@example.com\|”·置信度0.95联络电话ContactTelephone已确认保存手动填写·置信度1.00住址HomeAddress已确认保存原文依据：“\|住址\|Flat12,3ExampleTerrace,MongKok,Kowloon\|”·置信度0.95现读学校CurrentSchool已确认保存原文依据：“\|现读学校\|ExampleCatholicPrimarySchool\|”·置信度0.95年级CurrentGrade已确认保存原文依据：“\|年级\|Primary3\|”·置信度0.95父亲姓名FatherName已确认保存原文依据：“\|父亲\|何志伟\|”·置信度0.95母亲姓名MotherName已确认保存原文依据：“\|母亲\|梁小玲\|”·置信度0.95语言Languages已确认Cantonese、English、Mandarin原文依据：“\|语言\|Cantonese,English,Mandarin\|”·置信度0.92·列表字段暂不支持逐项编辑，可修改简历后重新解析教育经历EducationHistory已确认ExampleCatholicPrimarySchoolPrimary（2021-2025）原文依据：“\|教育经历\|2021-2025ExampleCatholicPrimarySchool（Primary）\|”·置信度0.92·列表字段暂不支持逐项编辑，可修改简历后重新解析奖项与活动Awards&Activities已确认校际绘画比赛优异奖（2024）原文依据：“\|奖项\|2024校际绘画比赛优异奖\|”·置信度0.92·列表字段暂不支持逐项编辑，可修改简历后重新解析导出修正记录删除本地档案 | 通过 |
| E. 隐私与本地存储：记录人工修正并导出 → 二次确认删除后 storage.local 不再保留档案与修正记录 | 导出文件名 | 包含「hksa-corrections-」 | hksa-corrections-20261215T102828Z.json | 通过 |
| E. 隐私与本地存储：记录人工修正并导出 → 二次确认删除后 storage.local 不再保留档案与修正记录 | 导出文件已保存 | true | true | 通过 |
| E. 隐私与本地存储：记录人工修正并导出 → 二次确认删除后 storage.local 不再保留档案与修正记录 | 导出内容 schema | hksa.corrections.export.v1 | hksa.corrections.export.v1 | 通过 |
| E. 隐私与本地存储：记录人工修正并导出 → 二次确认删除后 storage.local 不再保留档案与修正记录 | 导出修正条数 | 1 | 1 | 通过 |
| E. 隐私与本地存储：记录人工修正并导出 → 二次确认删除后 storage.local 不再保留档案与修正记录 | 导出修正字段 | phone | phone | 通过 |
| E. 隐私与本地存储：记录人工修正并导出 → 二次确认删除后 storage.local 不再保留档案与修正记录 | 导出修正前值 | 61230000 | 61230000 | 通过 |
| E. 隐私与本地存储：记录人工修正并导出 → 二次确认删除后 storage.local 不再保留档案与修正记录 | 导出修正后值 | 61234567 | 61234567 | 通过 |
| E. 隐私与本地存储：记录人工修正并导出 → 二次确认删除后 storage.local 不再保留档案与修正记录 | 删除前 storage.local 已保存修正记录键 | true | true | 通过 |
| E. 隐私与本地存储：记录人工修正并导出 → 二次确认删除后 storage.local 不再保留档案与修正记录 | 二次确认按钮文案 | 包含「确认删除本地档案」 | 确认删除本地档案？ | 通过 |
| E. 隐私与本地存储：记录人工修正并导出 → 二次确认删除后 storage.local 不再保留档案与修正记录 | 删除后档案卡片显示空状态 | 我的档案尚未建立档案上传简历或粘贴文本后，会自动解析为结构化字段并保存在本机。 | 我的档案尚未建立档案上传简历或粘贴文本后，会自动解析为结构化字段并保存在本机。 | 通过 |
| E. 隐私与本地存储：记录人工修正并导出 → 二次确认删除后 storage.local 不再保留档案与修正记录 | 删除后不再显示档案统计 | 0 | 0 | 通过 |
| E. 隐私与本地存储：记录人工修正并导出 → 二次确认删除后 storage.local 不再保留档案与修正记录 | 删除后不再显示删除按钮 | 0 | 0 | 通过 |
| E. 隐私与本地存储：记录人工修正并导出 → 二次确认删除后 storage.local 不再保留档案与修正记录 | 删除后不再显示导出按钮 | 0 | 0 | 通过 |
| E. 隐私与本地存储：记录人工修正并导出 → 二次确认删除后 storage.local 不再保留档案与修正记录 | storage.local 不再保留档案键 | false | false | 通过 |
| E. 隐私与本地存储：记录人工修正并导出 → 二次确认删除后 storage.local 不再保留档案与修正记录 | storage.local 不再保留修正记录键 | false | false | 通过 |
| E. 隐私与本地存储：记录人工修正并导出 → 二次确认删除后 storage.local 不再保留档案与修正记录 | 重新打开后填表页为空档案提示 | 包含「还没有本地档案」 | 还没有本地档案请先在「我的档案」上传简历并解析，再回来扫描申请网页。去建立档案 | 通过 |


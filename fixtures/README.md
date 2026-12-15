# 测试与探查夹具

本目录用于 M0 侦察和后续回归测试。仓库是公开的，所有数据必须是虚构或不可逆匿名化的内容。

## 禁止出现

- 真实未成年人或家长的姓名、证件号、电话、住址、邮箱、学校与照片
- 真实申请门户页面里的个人账号信息

## 目录约定

- `resumes/<case>/resume.md`：虚构学生简历文本
- `resumes/<case>/expected.json`：人工标注的字段答案，格式 `{ "resume": "resume.md", "fields": { "<字段>": "<值>" } }`
- `portals/<site>/index.html`：虚构申请门户页面快照；同目录 `expected.json` 为逐字段期望（`eval:matching`、`tests/adapters.test.ts` 与 E2E 使用；可选 `unlabeledFields`）
- `predictions/<case>.json`：M0 静态预测基线，格式 `{ "<字段>": "<值>" }`（目前仅保留 `sample-student-a.json`）

## 相关文档

- 文档总导航：[docs/README.md](../docs/README.md)
- 接入新门户/真实站点：[docs/guides/supported-sites.md](../docs/guides/supported-sites.md)
- 报告索引：[reports/README.md](../reports/README.md)

## 运行

```sh
npm run eval:resume     # 规则解析器评测（M2）
npm run eval:matching   # 扫描与匹配评测（M3/M5）
npm run probe           # M0 静态预测/门户盘点基线
```

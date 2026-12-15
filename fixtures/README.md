# 测试与探查夹具

本目录用于 M0 侦察和后续回归测试。仓库是公开的，所有数据必须是虚构或不可逆匿名化的内容。

## 禁止出现

- 真实未成年人或家长的姓名、证件号、电话、住址、邮箱、学校与照片
- 真实申请门户页面里的个人账号信息

## 目录约定

- `resumes/<case>/resume.md`：虚构学生简历文本
- `resumes/<case>/expected.json`：人工标注的字段答案，格式 `{ "resume": "resume.md", "fields": { "<字段>": "<值>" } }`
- `../predictions/<case>.json`：某次抽取的预测结果，格式 `{ "<字段>": "<值>" }`
- `portals/<site>/index.html`：申请门户页面快照，用于字段识别探查

## 运行

```sh
npm run probe
```

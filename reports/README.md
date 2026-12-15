# 评测与报告索引

`reports/` 下的报告均由脚本生成，请勿手工编辑；运行对应命令会覆盖更新。最新总体数字见根目录 [README.md](../README.md#最新评测快照2026-12-15)。

## 核心门禁报告

由 `npm run gate` 中的评测与 E2E 步骤生成：

| 报告 | 生成命令 | 内容 |
| --- | --- | --- |
| [eval-resume.md](eval-resume.md) | `npm run eval:resume` | M2 本地规则解析：7 份虚构简历、110 个字段的逐字段结果、核心准确率、错填/漏填与溯源 |
| [eval-matching.md](eval-matching.md) | `npm run eval:matching` | M3/M5 表单扫描与匹配：4 个虚构站点、47 个字段的结构、状态、key、fillValue、安全计数与门槛 |
| [e2e-report.md](e2e-report.md) | `npm run e2e` | M4/M5/M6 真实 Chromium 加载 MV3 扩展的端到端断言明细与场景 A–E |

发布前先读这三份报告，确认数字没有回退；规则见 [发布门禁与反馈闭环](../docs/release/release-gates.md)。

## M0 历史基线

由 `npm run probe` 系列命令生成，仅用于保留 M0 静态预测与门户字段盘点基线，不替代上述评测：

| 报告 | 生成命令 | 内容 |
| --- | --- | --- |
| [probe-report.md](probe-report.md) | `npm run probe` | 聚合报告：简历解析探查基线 + 门户页面字段识别探查 |
| [probe-resume.md](probe-resume.md) | `npm run probe:resume` | 仅简历解析探查基线（基于 `fixtures/predictions/` 静态预测） |
| [probe-portals.md](probe-portals.md) | `npm run probe:portal` | 仅 4 个虚构门户页面的字段识别盘点 |

## 复跑方式

```sh
npm run gate            # 类型检查 + 全部单测 + 解析评测 + 匹配评测 + E2E + 打包校验
npm run eval:resume     # 只更新解析评测报告
npm run eval:matching   # 只更新匹配评测报告
npm run e2e             # 只更新 E2E 报告
npm run probe           # 更新 M0 基线报告
```

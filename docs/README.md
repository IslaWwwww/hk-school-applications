# 文档导航

仓库文档按用途分为三组；快速开始、常用命令与最新评测快照见根目录 [README.md](../README.md)。

## 产品与规划

| 文档 | 内容 |
| --- | --- |
| [开发路径](product/development-path.md) | 产品范围与禁区、架构分层、M0–M6 里程碑、实施结果与验收指标对照 |
| [M0 侦察记录](product/m0-recon.md) | 虚构简历语料、门户夹具清单、简历解析方案决策 |

## 接入与验证

| 文档 | 内容 |
| --- | --- |
| [已支持站点](guides/supported-sites.md) | 覆盖清单、逐站规则与已知限制、表单能力边界、接入真实门户的流程 |
| [测试夹具说明](../fixtures/README.md) | 虚构简历、门户快照与 M0 预测基线的目录约定 |
| [评测报告索引](../reports/README.md) | 各报告内容、生成命令与最新结果入口 |

## 发布与合规

| 文档 | 内容 |
| --- | --- |
| [发布门禁与反馈闭环](release/release-gates.md) | `npm run gate`、门槛与最新结果、回归规则、人工修正闭环、发布清单 |
| [隐私政策](release/privacy-policy.md) | 本地存储、模型请求边界、权限说明与数据删除方式 |
| [Chrome Web Store 上架文案与材料](release/store-listing.md) | 商店描述、权限用途、远程代码声明、数据披露建议与外部待办 |

## 目录约定

- `product/`：说明“做什么、为什么、做到哪一步”。
- `guides/`：说明如何接入新站点、补充夹具与验证。
- `release/`：发布门禁、隐私政策与商店上架材料。
- 自动生成的评测数据统一放在 [`reports/`](../reports/README.md)，不要手工编辑。

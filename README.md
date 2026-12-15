# hk-school-applications

香港中小学申请资料与流程整理，以及“香港中小学申请助手”产品开发仓库。

## 开发文档

- [开发路径](docs/development-path.md)：简历解析与申请表自动填写的产品规划与里程碑
- [M0 侦察记录](docs/m0-recon.md)：待确认的门户清单与解析方案
- [M0 探查报告](reports/probe-report.md)：由评测脚本生成的基线数字

## 当前进度

M0 脚手架已搭好。`src/probe` 是探查脚本的纯逻辑，`fixtures` 是虚构语料与门户快照，`predictions` 是一次抽取的预测结果，`reports` 是可复跑生成的探查报告。

## 常用命令

```sh
npm install
npm test
npm run typecheck
npm run probe          # 生成 reports/probe-report.md
npm run probe:resume   # 只评简历解析基线
npm run probe:portal   # 只探查门户页面快照
```

## 目录结构

```text
src/probe/        简历解析评测指标与门户字段识别探查（纯函数）
scripts/          probe 命令行入口，读写夹具与报告
tests/            Vitest 行为测试
fixtures/         虚构简历语料与门户页面快照
predictions/      某次抽取的预测结果
reports/          由 npm run probe 生成的探查报告
docs/             开发路径与 M0 侦察记录
```

# hk-school-applications

香港中小学申请资料与流程整理，以及“香港中小学申请助手”产品开发仓库。

## 开发文档

- [开发路径](docs/development-path.md)：简历解析与申请表自动填写的产品规划与里程碑
- [M0 侦察记录](docs/m0-recon.md)：待确认的门户清单与解析方案
- [M0 探查报告](reports/probe-report.md)：由评测脚本生成的基线数字

## 当前进度

M0 脚手架已搭好。`src/probe` 是探查脚本的纯逻辑，`fixtures` 是虚构语料与门户快照，`predictions` 是一次抽取的预测结果，`reports` 是可复跑生成的探查报告。

## 本地交互原型（M0 → M1 预览）

`demo/` 是一个零依赖的静态交互原型，用虚构数据演示完整流程：上传简历（或使用示例简历）→ 核对解析字段 → 打开模拟申请页 → 点击右下角“申请助手”扫描、预览匹配 → 一键填入 → 撤销。

直接用浏览器打开 `demo/index.html` 即可，无需构建，也无需联网。解析与字段匹配均为本地规则模拟（未接入真实大模型），数据只保存在当前页面内存，不会自动提交申请。

## 常用命令

```sh
npm install
npm test
npm run typecheck
npm run probe          # 生成 reports/probe-report.md
npm run probe:resume   # 只评简历解析基线
npm run probe:portal   # 只探查门户页面快照

# 可选：不想直接双击文件时，在仓库根目录起一个静态服务器
python3 -m http.server 8080   # 然后打开 http://127.0.0.1:8080/demo/
```

## 目录结构

```text
src/probe/        简历解析评测指标与门户字段识别探查（纯函数）
scripts/          probe 命令行入口，读写夹具与报告
tests/            Vitest 行为测试
fixtures/         虚构简历语料与门户页面快照
predictions/      某次抽取的预测结果
reports/          由 npm run probe 生成的探查报告
demo/             零依赖本地交互原型（虚构数据，模拟完整流程）
docs/             开发路径与 M0 侦察记录
```

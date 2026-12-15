# 简历解析评测（M2）

> 由 `npm run eval:resume` 生成，请勿手工编辑。评测脚本直接调用真实的 `extractResumeText` 与 `extractResumeProfile`。

已评测语料：7 份（虚构语料，由规则抽取器 `rules` 端到端解析）

### 总体指标

| 指标 | 数值 |
| --- | --- |
| 期望字段总数 | 110 |
| 正确 | 110（100.0%） |
| 错填（值错 + 多填） | 0（值错 0，多填 0；0.0%） |
| 漏填 | 0（0.0%） |
| 核心字段准确率 | 85/85 = 100.0%（门槛 ≥ 95%） |
| 核心字段错填 / 漏填 | 0 / 0 |
| 溯源覆盖率（有值字段含原文片段） | 110/110 = 100.0%（门槛 100%） |
| 发布门槛 | 通过 |

### 按字段统计

| 字段 | 核心 | 期望 | 正确 | 错填 | 多填 | 漏填 |
| --- | --- | --- | --- | --- | --- | --- |
| `address` | 是 | 6 | 6 | 0 | 0 | 0 |
| `awards` | 否 | 2 | 2 | 0 | 0 | 0 |
| `birthCertNo` | 否 | 2 | 2 | 0 | 0 | 0 |
| `currentGrade` | 是 | 6 | 6 | 0 | 0 | 0 |
| `currentSchool` | 是 | 6 | 6 | 0 | 0 | 0 |
| `dateOfBirth` | 是 | 7 | 7 | 0 | 0 | 0 |
| `educationHistory` | 否 | 2 | 2 | 0 | 0 | 0 |
| `email` | 是 | 7 | 7 | 0 | 0 | 0 |
| `fatherNameZh` | 是 | 6 | 6 | 0 | 0 | 0 |
| `fatherOccupation` | 否 | 2 | 2 | 0 | 0 | 0 |
| `fatherPhone` | 否 | 1 | 1 | 0 | 0 | 0 |
| `fullNameEn` | 否 | 6 | 6 | 0 | 0 | 0 |
| `gender` | 是 | 7 | 7 | 0 | 0 | 0 |
| `givenNameEn` | 是 | 7 | 7 | 0 | 0 | 0 |
| `guardianName` | 否 | 1 | 1 | 0 | 0 | 0 |
| `guardianPhone` | 否 | 1 | 1 | 0 | 0 | 0 |
| `guardianRelation` | 否 | 1 | 1 | 0 | 0 | 0 |
| `hkid` | 否 | 2 | 2 | 0 | 0 | 0 |
| `languages` | 否 | 2 | 2 | 0 | 0 | 0 |
| `motherNameZh` | 是 | 6 | 6 | 0 | 0 | 0 |
| `motherOccupation` | 否 | 2 | 2 | 0 | 0 | 0 |
| `motherPhone` | 否 | 1 | 1 | 0 | 0 | 0 |
| `nationality` | 是 | 6 | 6 | 0 | 0 | 0 |
| `phone` | 是 | 7 | 7 | 0 | 0 | 0 |
| `studentNameZh` | 是 | 7 | 7 | 0 | 0 | 0 |
| `surnameEn` | 是 | 7 | 7 | 0 | 0 | 0 |

### 语料明细

| 语料 | 期望字段 | 正确 | 错填 | 多填 | 漏填 | 溯源 | 边界问题 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| sample-student-a | 14 | 14 | 0 | 0 | 0 | 14/14 | 0 |
| sample-student-b | 14 | 14 | 0 | 0 | 0 | 14/14 | 0 |
| sample-student-c | 14 | 14 | 0 | 0 | 0 | 14/14 | 0 |
| sample-student-d | 24 | 24 | 0 | 0 | 0 | 24/24 | 0 |
| sample-student-e | 8 | 8 | 0 | 0 | 0 | 8/8 | 0 |
| sample-student-f | 17 | 17 | 0 | 0 | 0 | 17/17 | 0 |
| sample-student-g | 19 | 19 | 0 | 0 | 0 | 19/19 | 0 |


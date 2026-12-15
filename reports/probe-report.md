# M0 探查报告

> 由 `npm run probe` 生成，请勿手工编辑。目标门户清单与解析方案决策见 `docs/product/m0-recon.md`。

## 简历解析探查基线

已评测语料：1 份

### 总体指标

| 指标 | 数值 |
| --- | --- |
| 字段总数 | 14 |
| 正确 | 11（78.6%） |
| 错填 | 1（7.1%） |
| 漏填 | 2（14.3%） |

### 按字段统计

| 字段 | 字段数 | 正确 | 错填 | 漏填 | 正确率 | 错填率 | 漏填率 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `address` | 1 | 0 | 0 | 1 | 0.0% | 0.0% | 100.0% |
| `currentGrade` | 1 | 1 | 0 | 0 | 100.0% | 0.0% | 0.0% |
| `currentSchool` | 1 | 1 | 0 | 0 | 100.0% | 0.0% | 0.0% |
| `dateOfBirth` | 1 | 1 | 0 | 0 | 100.0% | 0.0% | 0.0% |
| `email` | 1 | 1 | 0 | 0 | 100.0% | 0.0% | 0.0% |
| `fatherNameZh` | 1 | 1 | 0 | 0 | 100.0% | 0.0% | 0.0% |
| `fullNameEn` | 1 | 0 | 0 | 1 | 0.0% | 0.0% | 100.0% |
| `gender` | 1 | 1 | 0 | 0 | 100.0% | 0.0% | 0.0% |
| `givenNameEn` | 1 | 1 | 0 | 0 | 100.0% | 0.0% | 0.0% |
| `motherNameZh` | 1 | 1 | 0 | 0 | 100.0% | 0.0% | 0.0% |
| `nationality` | 1 | 1 | 0 | 0 | 100.0% | 0.0% | 0.0% |
| `phone` | 1 | 0 | 1 | 0 | 0.0% | 100.0% | 0.0% |
| `studentNameZh` | 1 | 1 | 0 | 0 | 100.0% | 0.0% | 0.0% |
| `surnameEn` | 1 | 1 | 0 | 0 | 100.0% | 0.0% | 0.0% |

### 错填与漏填明细

#### sample-student-a

- 漏填 `fullNameEn`：期望「Chan Siu Mei」
- 错填 `phone`：期望「+852 6123 4567」，预测「+852 6123 4560」
- 漏填 `address`：期望「Flat 8B, 12 Example Road, Kowloon Tong, Kowloon」


## 门户页面字段识别探查

每个快照统计可填控件数量与标签强度。强标签来自 label、aria-label、aria-labelledby；弱标签来自 placeholder、title、name 或 id；其余为无标签。

### 快照汇总

| 快照 | 可填控件 | 强标签 | 弱标签 | 无标签 | 强标签占比 | 跳过控件 |
| --- | --- | --- | --- | --- | --- | --- |
| brightpath-primary | 11 | 11 | 0 | 0 | 100.0% | 0 |
| harbour-secondary | 11 | 10 | 1 | 0 | 90.9% | 0 |
| sample-application-form | 14 | 12 | 1 | 1 | 85.7% | 1 |
| sunrise-primary | 13 | 13 | 0 | 0 | 100.0% | 1 |

### brightpath-primary

| 控件类型 | 数量 |
| --- | --- |
| `checkbox` | 1 |
| `date` | 1 |
| `email` | 1 |
| `radio` | 2 |
| `select` | 2 |
| `text` | 4 |

### harbour-secondary

| 控件类型 | 数量 |
| --- | --- |
| `date` | 1 |
| `radio` | 2 |
| `tel` | 1 |
| `text` | 6 |
| `textarea` | 1 |

### sample-application-form

| 控件类型 | 数量 |
| --- | --- |
| `date` | 1 |
| `email` | 1 |
| `radio` | 2 |
| `select` | 1 |
| `tel` | 1 |
| `text` | 7 |
| `textarea` | 1 |

### sunrise-primary

| 控件类型 | 数量 |
| --- | --- |
| `checkbox` | 1 |
| `date` | 1 |
| `email` | 1 |
| `select` | 2 |
| `tel` | 1 |
| `text` | 5 |
| `textarea` | 2 |


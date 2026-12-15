# 门户页面字段识别探查

每个快照统计可填控件数量与标签强度。强标签来自 label、aria-label、aria-labelledby；弱标签来自 placeholder、title、name 或 id；其余为无标签。

### 快照汇总

| 快照 | 可填控件 | 强标签 | 弱标签 | 无标签 | 强标签占比 | 跳过控件 |
| --- | --- | --- | --- | --- | --- | --- |
| sample-application-form | 14 | 12 | 1 | 1 | 85.7% | 1 |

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


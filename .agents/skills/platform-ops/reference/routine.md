# 例行清单

先按 [Todone](todone.md) 找 Type=2 的分组。任务表存名称和层级，routine_nodes 存规则和当前标记，不保留每期的完整历史。后端只保存字符串，按本地日期解释周期。

## 拼出一张清单

```bash
plat call todone getDirTree
plat call todone getSubGroup '{"ParentDirID":1,"GroupID":12}'
plat call todone getTasks '{"ParentDirID":1,"GroupID":12,"SubGroupID":34,"ContainDone":true}'
plat call todone getRoutine '{"DirID":1,"GroupID":12}'
plat guide api PRoutineNode
```

每栏查一次任务。用 Kind 和 NodeID 联接，0 是清单 GroupID，1 是栏 SubGroupID，2 是任务 ID。节点缺失表示默认配置，布尔值 false，字符串空。Folder 只组织子项，Optional 不影响完成，Temp 是本次补充，Paused 停用自身和子树。任务节点写回时补真实 SubGroupID，服务端返回的可能为 0。

## 哪一期该做

Rule 是 JSON 字符串，空串继承最近有规则的上级，根默认手动。独立节奏的子项不参与父级完成判断。只统计同节奏且未停用的事项。周期从 start 当天起算，grace 是可选宽限天数，过截止日才算逾期。日历刷新后进入新一期，不写库。

| 例子 | 含义 |
|---|---|
| `{"kind":"manual"}` | 手动清空 |
| `{"kind":"day","every":3,"start":"2026-01-01","grace":1}` | 每三天，宽限一天 |
| `{"kind":"week","every":2,"weekdays":[1,5],"start":"2026-01-05"}` | 隔周周一和周五，周一开周，0 是周日 |
| `{"kind":"month","every":3,"offset":2,"day":{"type":"last"},"start":"2026-01-01"}` | 自然季度末，offset 从 0 起。也支持 date 指定几号或 nth 配 weekday，nth=-1 表示最后一个 |
| `{"kind":"after","days":10,"start":"2026-01-01"}` | 完成后十天再做 |

## 勾选与恢复

- saveRoutine 传 DirID、GroupID、Nodes（仅变化节点，每个完整保留原字段）。不要用普通任务的 setTaskDone。改一个节点时，先复制旧 Mark 到 PrevMark。跟随上级的叶子写勾选时刻 ISO，本地日期不早于本期开始才算完成。自带节奏的节点写 `本期开始日|完成日`，日期用 YYYY-MM-DD。最后一个必做项完成或重新打开时，同步更新所属节奏层，一次提交。
- 最多提前一期。日历节奏层提前写 `下期开始日|今天`，跟随叶子写 `勾选时刻|下期开始日`，按较晚日期判断。after 提前完成从今天重算，部分完成时节奏层写 `今天|`，剩余事项立即待做。
- 取消优先恢复 PrevMark，再清 PrevMark。没有旧标记时，手动清空，after 写 `本期开始日|`，日历节奏写 `上期开始日|上期开始日`（无上期才留空），避免虚增漏做期数。
- 暂停保留数据。恢复时跟随项回到本期待做，独立节奏若已过期就跳过本期。刷新不会删除临时项。“清空重来”只重置手动节奏，留下的 Temp 改为 false，确需删除的按栏分组放入 DelTasks，遵循总指南的删除规则。
- 例子为一个手动、无独立规则的叶子，真实写入从 getRoutine 合并字段，按实际勾选时间填写，再用 `plat call todone saveRoutine @nodes.json` 预览。执行后回读 getRoutine 验证。

```json
{"DirID":1,"GroupID":12,"Nodes":[{"Kind":2,"NodeID":56,"SubGroupID":34,"Folder":false,"Optional":false,"Paused":false,"Temp":false,"Rule":"","Mark":"2026-12-24T08:00:00+08:00","PrevMark":""}]}
```

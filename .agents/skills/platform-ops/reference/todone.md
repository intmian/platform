# Todone 普通任务和关注

需要 admin 或 todone 权限。目录可再套目录，目录下是分组，分组下是子分组（栏），栏里是任务和子任务。分组 Type 为 0 普通任务、1 [娱乐库](library.md)、2 [例行清单](routine.md)。链接 `/todone/g/分组ID`，分组移动后从目录树重新取父目录。

## 找清单与任务

```bash
plat call todone getDirTree
plat call todone getSubGroup '{"ParentDirID":1,"GroupID":12}'
plat call todone getTasks '{"ParentDirID":1,"GroupID":12,"SubGroupID":34,"ContainDone":true}'
plat call todone getTask '{"DirID":1,"GroupID":12,"SubGroupID":34,"TaskID":56}'
plat guide api PTask
```

示例 ID 换成实际值。先 getDirTree，递归 data.DirTree 下 ChildrenDir 和 ChildrenGrp，父目录取所在层 RootDir.ID。服务刚重启时也靠它加载用户。列表请求用 ParentDirID，单任务用 DirID。要查已完成任务带 ContainDone。一次拉目标栏在本地按 Title、Note 筛选，按 ParentID 还原树（0 是顶层）。D1 按读取行数计费。

## 新建、完成、改动和移动

```bash
plat call todone createTask '{"DirID":1,"GroupID":12,"SubGroupID":34,"ParentTask":0,"Title":"买牛奶","Started":true,"TaskType":0}'
plat call todone setTaskDone '{"DirID":1,"GroupID":12,"SubGroupID":34,"TaskID":56,"Done":true}'
plat call todone changeTask @change.json
plat guide api taskMove
```

- 写命令按总指南预览后加 --yes。新栏建任务前先 getTasks 加载排序，建子任务把 ParentTask 换成父 ID。普通任务默认 Started=true。getTask 返回的 data.Task 是完整对象，改标题、备注、开始或截止时间时把整条放到 changeTask 的 Data，外层给 DirID、GroupID、SubGroupID。日期用带时区的 RFC3339，保留其他字段和已有空时间。
- 完成或恢复用 setTaskDone，只改 Done。完成父任务后，子任务在库里可能仍未完成。跨栏 taskMove 传源位置、TaskIDs、目标 TrgDir/TrgGroup/TrgSubGroup、TrgParentID、参照 TrgTaskID 和 After，回读两边。顺序由栏的任务序列管理，不靠改 Task.Index。
- 目录、分组、栏各自有 create/change/del 命令。先查 api 的实际字段，尤其 createGroup 的 ParentDir、GroupType 和 changeGroup 的 ParentDirID。分组、任务软删，目录、子分组硬删。delTask 的 TaskID 是数组。删除走总指南备份规则。

## 关注与收藏

```bash
plat call todone getOverview
plat call todone setGroupFavorite '{"ParentDirID":1,"GroupID":12,"SubGroupID":0,"Favorite":true}'
```

getOverview 给 Groups、SubGroups、Favorites、Tasks、RoutineNodes。收藏整组时 SubGroupID=0，也可只收藏一栏。普通任务只含收藏范围，默认只含未完成任务。看今天刚完成的可传 DoneSince 为本地今天零点的 RFC3339 时间。这里的 Task 不含 Note，不能用来 changeTask。

关注上半区只放收藏且有日期的普通任务和有周期的例行，娱乐库不参与。开始日期未到看接下来 7 天，过截止或未开始却过了开始日算逾期，今天开始或截止归今天。没有日期的去清单内查。例行可能整张返回，展示要按收藏范围筛。

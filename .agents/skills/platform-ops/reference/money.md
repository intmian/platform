# 家庭记账

按日期做资产快照和对账。每个账本有一套项目配置，每期一条记录，包含各项目余额和本期事件。用户说“买了电脑”可以记事件，不能凭事件推断哪个账户少了多少钱。看板和资产变动以已确认记录为准。

## 先找账本和记录

```bash
plat money books
plat money dashboard -b 家庭
plat money items -b 家庭
plat money history -b 家庭
plat money show -b 家庭 -r 记录ID --json
```

- 只有一个可见账本时省略 `-b`，否则给完整名称或 ID。同名用 ID。book/list 和 dashboard/get 允许管理员或被授权的查看者。其余管理接口需要 admin。看板返回已确认记录，CLI 取最新一期。
- 读命令支持 `--json`，金额字段单位为分。普通显示和命令输入用元。`items` 查计算开关和主平账账户，`history` 列记录 ID，`show` 看每项数值和事件。
- 日常默认本机今天最新创建的草稿。`--date YYYY-MM-DD` 指定日期，show/review 指定日期且没有草稿时也能看当天已确认记录。多条同日记录用 `-r 记录ID` 精确选择。修改已确认记录必须明确指定 -r，改完仍是已确认。

## 做一次对账

```bash
plat money start -b 家庭
plat money set 招商银行 -b 家庭 --ledger 12000 --actual 12345.67
plat money set 信用卡 -b 家庭 --actual 600
plat money set 基金 -b 家庭 --actual 82000 --principal 5000 --note "追加本金"
plat money event "本月购买电脑" -b 家庭
plat money show -b 家庭
plat money review -b 家庭
plat money confirm -b 家庭
```

上面写命令是预览。每次要保存就按总指南给那一条加 `--yes`，再进入下一步。只填余额、追加事件或要求复核时保留草稿。明确要确认本期才执行 `confirm --yes`。已经确认过的记录不能删，仍能改。

1. `start` 复用同日最新草稿。要另建用 `--new`。新草稿只包含启用项目，优先沿用目标日期前最近一期已确认余额。没有更早记录时按后端默认沿用最新已确认记录，预览会提醒。指定来源用 `--from-record ID`。没有历史则从零开始。事件和本金变动不沿用。
2. `set` 每次改一个项目，可用 ID。账面值是已记账余额，实际值是查到的余额。参与平账的项目同时写 actual 和 current，非平账项目只写 current。`--principal` 是本期净转入额，转出为负，重复设置会替换。`--note ''` 清空该项目备注。没说的字段保持原值，包括零与未填写的区别。
3. `event` 追加一条本期事件。每次执行都会新增，超时重试前先看 show。`review` 在本地汇总、列记账建议，不调用会保存的 compute。系统没有逐项“已核对”标志，金额与上期相同只能提示复查，不能断言漏填。建议不会自动执行。
4. 保存和确认前看预览中的账本、日期、记录 ID。网页会自动保存，record/update 整条覆盖且没有版本锁，避免同时在两边改同一条。改完回读核对。补改历史金额后检查下一期的上期值，已有非零上期值不会自动跟改。

## 怎么算

- 项目 type 仅用于展示。includeInCash 算现金，includeInNetAsset 算正资产，includeInLiability 算负债。负债可输正负，存为负，展示绝对值。净资产等于总资产减负债。净资产负债率的分母取净资产绝对值，资产负债率的分母取总资产，分母为零时显示零。
- includeInInvestmentProfit 开启时，投资收益等于本期减上期再减本金变动。本金变动非零时不算年化。首期按网页汇总公式显示，缺少上期时不要把期初余额解读为实际赚到的收益。
- includeInReconcile 开启时，实际值减账面值得到平账差额。正差额从主平账账户转入，负差额反向。有上期时，投资本金变动也按方向生成转账。主账户实际值减去扣完这些转账的理论值，余差计平账收入或支出。投资盈亏另列。没有主平账账户时只显示可算出的投资盈亏建议。

## 底层接口

路径统一加 `/misc/money/`，用 `plat guide api 路径片段` 查字段。通常传 bookId，单条记录再传 recordId。

| 目的 | 路径与注意事项 |
|---|---|
| 账本 | book/list、create、update、delete、grant-dashboard。update 传 id、name、primaryBalanceAccountId、enabled、viewerUsers 全套。授权传完整名单。删除是隐藏标记。 |
| 项目 | item/list、item/update。更新整份 items，保留旧 ID 和未修改项目。 |
| 对账 | record/list、get、create、update、compute、confirm、delete。update 传完整 record，保留 entries、events，剔除派生的 intervalDays。get 已返回计算后的视图。compute 会写库。只能删除草稿。 |
| 看板 | dashboard/get 返回 book、items、records、events 和最新记录信息，汇总在客户端计算。 |
| 备份和导入 | book/export-json 返回 archive。book/import-json 用 archive 克隆新账本。import/excel/preview 会保存预览，confirm 传 previewId，按日期工作表名如 26-04-06 导入，重名跳过，核对 skippedSheets。 |

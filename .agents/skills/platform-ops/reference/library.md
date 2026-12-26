# Library 娱乐库

图书、影视、游戏等共用作品模型。一个分组是一座独立的库，分类是作品资料。作品是一条 Task，Title 是标题，Note 里是 LibraryExtra JSON。周目表示一次阅读、观看或游玩。每个周目包含入库、状态、评分等日志。私人备注和正式评价另外存。

## 先看整个库

```bash
plat library groups
plat library list -q 标题 --json
plat library list -q 标题 --include-sensitive
plat library list --only-sensitive
plat library list -g 12 --category 图书 --favorite --sort score
plat library list -s 鸽了 --sort default
plat library stats
plat library timeline --since 2026-01-01 --until 2027-01-01 --json
plat library show 123 456
plat library history 123
plat library score list 123
```

- list、stats、timeline 默认跨库，`-g` 限一个分组，`-q` 搜标题、作者、分类和作品备注，`--category` 精确匹配，`--favorite` 只看收藏。按用户现有分类用词登记，可用 stats 先看分布。list 和 timeline 可带 --json。stats 返回 JSON，每部作品按当前状态、分类、主评分各计一次，空字符串表示缺项。list 和 stats 支持 `-s 无状态`。
- list、stats、timeline 默认排除敏感作品，带 `-q` 也一样。加 `--include-sensitive` 包含敏感作品，`--only-sensitive` 只看敏感作品，二者互斥。按 ID 查看或修改不受限制。网页搜索始终查全库。
- list 默认最近更新在前。`--sort default` 按网页顺序排进行中、搁置、无状态、等待、已完成、鸽了、放弃、归档，同状态收藏优先。`--sort score` 按主评分从高到低。
- timeline 按事件时间倒序，起始含、截止不含。取作品所有周目中最晚断点，隐藏更早日志。保留每条原始事件，不合并同日开始和完成。查某部作品未截断的历史用 history。全库筛选、统计和时间线都不拉私人备注或评价正文。
- show 查完整作品。history 按周目显示日志和 ID。需要私人备注时仅对指定作品加 `--notes`。正式评价只用 score list 查。要批量查作品用一次 show 多个 ID，避免多次全量拉库。

## 登记与补录

```bash
plat library record "作品名" --category 图书 --author 作者 --year 2024 --remark "别名" --favorite -s 等待
plat library record "作品名" --sensitive
plat library set 123 sensitive=1
plat library set 123 sensitive=0
plat library record "穹顶守护者" --category 游戏 --added "2026-12-18 23:09" --start "2026-12-18 23:09" --end "2026-12-19 00:09" -s 放弃 --score 3+ --comment "内容空泛"
plat library record --id 123 --new-round 二周目 --start 2026-12-20
plat library record --id 123 --end 2026-12-28 -s 已完成 --score 4 --main
plat library set 123 title=新标题 author=作者 year=2025 category=图书 remark=别名 favorite=0
plat library status 123 搁置 -c "等更新" --at 2026-12-23
```

写入先预览，按总指南加 `--yes`。同名先查作品，继续登记用 `--id`，确为另一部用 `--new`。多个库新增时用 `-g`。时间可写本地日期、日期时间或 `2026-12-18T23:09+08:00`。日期按本地零点。入库时间默认现在，历史补录可分别指定 `--added`、`--start`、`--end`、`--status-at` 和 `--score-at`。

敏感标记属于整部作品（`isSensitive`），缺省为否。record 加 `--sensitive` 可以在新建或补录时标记，省略时保留原值。set 用 `sensitive=1` 标记、`sensitive=0` 取消。单改标记不刷新作品更新时间。

四种文字各有用途。作品资料或别名写 remark，等待或搁置原因写 record 的 --reason 或 status 的 -c，正式评价跟评分写 --comment，自己的阅读笔记、观后感草稿等用 note。用户没提私人备注时不自动加。

## 状态和周目

最新状态日志决定全作品状态，与当前选中周目独立。0 等待、1 进行中、2 已完成、3 搁置、4 放弃、5 归档。搁置满 30 天且原因空显示“鸽了”。回填较早日志不覆盖之后的状态。资料、私人备注和评价正文不刷新 updatedAt，日志变化时跟最新的非备注、非断点日志。

```bash
plat library round add 123 学生时代 --at 2015-07-01 --keep-current
plat library record --id 123 -r 学生时代 --end 2015-08-01 -s 已完成 --score 5
plat library round set 123 2 --name 重读 --start 2026-01-01 --end ''
plat library round use 123 重读
plat library round del 123 重读
```

周目可用序号（从 1 起）、名称、ID 或唯一的前 8 位，省略用当前周目。新周目默认切过去，并结束未结束的当前周目。补旧周目用 --keep-current。record 传 --start 会补进行中，--end 要带状态，即使放弃也会结束该周目。仅改日期用 round set。删除周目会让关联私人备注和评分详情不可见，至少保留一个周目。

## 评分、笔记、封面

```bash
plat library score add 123 4- --at 2026-12-23 -r 1 --comment "节奏很好" --main
plat library score set 123 评分ID 4 --comment "修订后的评价" --main
plat library score del 123 评分ID
plat library note 123 "私人备注" --at 2026-12-23 -r 1
plat library note-set 123 备注ID --content "更新后的文字" --at 2026-12-24
plat library note-del 123 备注ID
plat library cover 123 ~/Downloads/cover.jpg --crop 10,20,600,900
plat library cover 123 --from-original
```

- 评分 1 至 5，可带 + 或 -。默认取最新评分，--main 指定主评分。评分和备注 ID 可写唯一的前 8 位。只改评价可省略分数，`--comment ''` 清空。保留网页已有的多维度评分。备注不能直接换周目，图片用 Markdown 保留在正文，交给 AI 总结时只取文字。
- 封面可给本地文件或图片网址，record 也能加 --cover。--crop 为原图像素左、上、宽、高，默认居中。需要 Pillow 和 file 或 admin 权限，原图、2:3 详情图和 480 宽预览图上传成功才关联作品。已有原图可重裁。

网页的评分助手用 /misc/ai/run，action 为 library.reviewNotesDigest，需要 ai 或 admin 权限。仅在用户要求总结时取当前周目的文字，返回优点、缺点和记录点，不能直接当成用户评价。请求和返回见 `plat guide api libraryReview`。

## 底层数据和修复

```bash
plat library edit 123 > work.json
plat library edit 123 @work.json
plat guide api LibraryTaskScope
```

- edit 导出和更新的是 LibraryExtra。`rounds` 每项含稳定 UUID、name、startTime、可选 endTime 和 logs。currentRound 是从 0 起的下标，mainScoreID 是评分 UUID。保留未知旧字段。日志 type 为 0 状态、1 评分、3 时间线断点、4 入库。设断点只留一条 `{"type":3,"time":"2026-01-01"}`。2 是历史备注，勿新增。加评分用专用命令。
- 库位于 Todone Type=1 分组的 `_library_items_` 子分组。底层用 getDirTree、getSubGroup、getTasks（ContainDone=true）、createTask、changeTask。后者必须携带完整任务。改前先读最新数据，不拿关注页的精简对象写回。
- 私人备注用 getLibraryNotes、create/change/delLibraryNote。评分详情用 get/create/changeLibraryScoreDetail。公共定位字段见 LibraryTaskScope，周目用 RoundID，编辑带 Revision。创建带 ClientRequestID。冲突先重读，不能直接覆盖。
- 评分分两步，先把日志存到作品，再按同一个评分 ID 写详情。第二步失败按 CLI 提示单独执行 `score set ... --comment ...`，不要重跑整条登记。

---
name: platform-ops
description: 用 CLI 直接读写线上 Platform 的数据，比如整理 Library（登记或补录作品、评分、封面、周目、备注）、查改任务、看账本和订阅。用户让 AI 代为操作线上数据时使用；写代码、改功能、本地调试时不要用。用户说“刷新平台操作技能”时也用它，按文末步骤更新。
---

# 线上数据操作

`scripts/plat.py` 用 API 令牌调线上后端接口。它只是接口的二次封装，能力不超过网页前端：令牌的权限默认跟随账号，账号能做的它都能做，账号没有的权限它也没有。

```bash
python3 .agents/skills/platform-ops/scripts/plat.py whoami
```

## 登录和切换账号

- 令牌在网页桌面右上角头像 → API 令牌 里生成。让用户自己在终端运行 `plat.py login`，把令牌粘贴进去（不回显），会保存到 `~/.config/platform-cli/config.json`。不要让用户把令牌贴进对话，也不要打印或读出配置文件内容。
- 本机可以存多个账号，日常用默认账号。用户要求用 admin 时，在子命令前加 `-a admin`，不要为此更改默认账号。权限不足时不要自动换号。选择顺序：`-a 用户名`、环境变量 `PLATFORM_TOKEN`、默认账号。
- 首次登录的账号是默认账号，之后登录不会切换，除非加 `login --default` 或用 `use`。退出默认账号后不会自动换成别的账号。`logout` 只移除本机令牌，不吊销线上的。
- 自定义地址用 `login --base 地址`，随账号保存，更新令牌时要再写一次；`PLATFORM_API` 临时覆盖地址。用 `PLATFORM_TOKEN` 时不继承默认账号的地址。
- `whoami` 报“身份无效”：令牌错了、过期了或者被吊销了，让用户重新生成并 `login`。
- `--env local` 连本地后端（`platform-local` 技能里那个），用测试账号自动登录。新写法、拿不准的批量操作先在本地试。

## 规则

- 读：直接做，不用问。
- 写：线上数据写命令默认只预览、不执行。核对预览里的环境和用户名，把预览内容用大白话告诉用户，等用户确认后，再用同一账号加 `--yes` 执行。多账号时预览和执行都用 `-a 用户名` 固定账号。用户在请求里已经说清楚要改什么、改成什么的，也算确认过了。
- 批量写（一次超过 20 条）：先把完整清单给用户看。写成一个循环调用 `plat.py ... --yes` 的小脚本，每条都打印结果，出错就停下。
- 删除，或者大批改写已有数据：照 `platform-data` 技能的要求，先备份再问。日常少量修改不用备份。
- 执行过的写操作，CLI 会在本机记一份（`~/.local/state/platform-cli/writes-YYYYMM.jsonl`，含改前的整条数据）。需要改回去时从这里找原值，不在数据库里另存快照。
- 预览里出现“已有同名作品”之类的提醒，要先告诉用户。

## 命令

```bash
plat() { python3 .agents/skills/platform-ops/scripts/plat.py "$@"; }   # zsh 不会拆分 $P，用函数
plat whoami                                  # 当前身份和权限；plat -a admin ... 仅这条命令用 admin
plat accounts                                # 本机账号；另有 login [--default]、use 用户名、logout [用户名 ...|--all]
plat call todone getDirTree                  # 通用：任意服务命令
plat post /misc/money/book/list              # 通用：任意平台接口

# 查
plat library list [-q 关键字] [-s 状态] [--json]   # 搜标题、作者、分类、作品备注；另有 library groups
plat library show <ID> [ID ...] [--notes]    # 完整数据 JSON
plat library history <ID> [--notes]          # 按周目看历史，带周目、评分、备注 ID

# 登记（主命令，新老作品都用它，各参数按需给）
plat library record "标题" --category 游戏 [--author ..] [--year ..] [--remark ..] [--favorite] \
  [--cover 文件或网址 [--crop 左,上,宽,高]] [--added 时间] [--start 时间] [--end 时间] \
  [-s 状态 [--reason ..] [--status-at 时间]] [--score 3+ [--comment 评价] [--score-at 时间] [--main]]
plat library record --id <ID> ...            # 在已有作品上继续记；-r 周目 指定周目，--new-round 名称 开新周目

# 单项
plat library set <ID> title=.. author=.. year=.. category=.. remark=.. favorite=1
plat library status <ID> 进行中 [-c 原因] [--at 时间] [-r 周目]
plat library score list <ID>                                   # 评分和评价
plat library score add <ID> 4- [--comment 评价] [--at 时间] [-r 周目] [--main]
plat library score set <ID> <评分ID> [4] [--comment ..] [--at ..] [--main]
plat library score del <ID> <评分ID>
plat library round add <ID> 二周目 [--at 时间] [--end 时间] [--keep-current]
plat library round set <ID> <周目> [--name ..] [--start ..] [--end 时间或'']
plat library round use|del <ID> <周目>
plat library note <ID> "备注内容" [--at 时间] [-r 周目]
plat library note-set <ID> <备注ID> [--content ..] [--at ..]
plat library note-del <ID> <备注ID>
plat library cover <ID> 文件或网址 [--crop 左,上,宽,高]        # 自动出原图、详情图、预览图
plat library cover <ID> --from-original [--crop ..]            # 用现有原图重裁
plat library edit <ID> > x.json                                # 导出整份数据，改完再
plat library edit <ID> @x.json                                 # 校验、显示改动、提交
```

- 时间写 `"2026-12-18 23:09"`（按本机时区）或带时区 `2026-12-18T23:09+08:00`，都不写就是现在。
- `<周目>` 写序号（从 1 起）、名称或 ID；评分、备注 ID 可以只写前 8 位。
- 没有单独命令的改动走 `edit`：改或删某条历史日志、设时间线断点（加一条 `{"type":3,"time":".."}`，全作品只留一条）。新评分不能从这里加。

### 例子

用户说“补一条《穹顶守护者》，游戏，12 月 18 日 23:09 开始，玩了一小时放弃，3+，内容空泛”：

```bash
plat library record "穹顶守护者" --category 游戏 --cover ~/Downloads/dome.jpg \
  --added "2026-12-18 23:09" --start "2026-12-18 23:09" --end "2026-12-19 00:09" \
  -s 放弃 --score 3+ --comment "内容空泛"
```

```bash
# 又开始二周目；后来通关并打分
plat library record --id 123 --new-round 二周目 --start "2026-12-20 20:00"
plat library record --id 123 --end "2026-12-28 22:00" -s 已完成 --score 4 --comment "二周目好玩"
# 补一个比当前周目更早的周目：先加，再往里登记
plat library round add 123 学生时代 --at 2015-07-01 --keep-current
plat library record --id 123 -r 学生时代 --end 2015-08-01 -s 已完成 --score 5
```

### 通用命令

通用的 `call`、`post` 按命令名判断读写：`get`/`list`/`search`/`check` 开头的命令，以及以 `/list`、`/get` 等结尾的路径，算只读，其余都要 `--yes`。请求体可以写成 `@文件.json`，也可以用 `-` 从标准输入读。

接口的参数和返回结构见 `reference/api.md`（自动生成，可能比代码旧，对不上时以源码为准）。

## Library 要点

完整的产品规则在 `frontend/src/todone/AGENTS.md`，数据结构在 `frontend/src/todone/net/protocal.ts`。优先用上面的命令，下面这些它们已经处理好了；自己用通用层改的时候要守住：

- 四种文字别混：**作品备注**（`remark`，作品本身的说明，别名也写这里，能搜到）、**正式评价**（`--comment`，跟着评分走）、**状态原因**（`--reason`，主要给等待、搁置用）、**私人备注**（`note`，用户没提就不要加）。
- 一个作品是一个 Task，`Task.Note` 里存 `LibraryExtra` JSON。作品放在 Library 分组下名为 `_library_items_` 的子分组里。
- 当前状态不存字段，看时间最晚的状态日志（`type=0`）推导，所以补录更早的状态不影响当前状态。`updatedAt` 跟着最新一条非备注、非时间线截止的日志走；只改信息不动它。
- 和网页不同的两处（已定）：`record` 给了 `--start` 会补一条“进行中”日志；给了 `--end`，不管什么状态都写周目结束时间（网页只有“已完成”会写）。
- 私人备注在 `library_notes` 表，按周目的 `id` 归属，绝不写进 `Task.Note`。备注不能换周目，要换就删了重加。
- 评分要写两处：作品里的评分日志，和 `library_score_details` 里的评价正文。作品先存，正文后写；后一步失败时 CLI 会给出补写命令，照着补，不要重跑原命令。多维度评分在网页上打，CLI 改正文时会原样保留。
- 删周目后，里面的私人备注和评价正文还在库里，只是看不到。
- 封面要用 Pillow，缺了就 `python3 -m pip install --user pillow`。上传需要账号有 `file` 权限，三张都传成功才会改作品。
- 用 `changeTask` 时要传完整的 Task（先读出来再改），只改需要改的字段，不要顺手“清理”旧字段。

## 通用层的坑

- 后端出错只回 `svr error`，多半是参数不对，或者服务刚重启。服务重启后先调一次 `getDirTree`，CLI 的 Library 命令会自动先调。
- 在新的子分组里建任务之前，先对它调一次 `getTasks`，详见 `backend/AGENTS.md`。
- D1 按读取的行数计费。不要为了找一条数据反复全量 `getTasks`，一次读出来在本地筛。

## 刷新技能

只在用户要求时做，平时改代码不用管这个技能。

1. 运行 `python3 .agents/skills/platform-ops/scripts/gen_catalog.py`，重新生成 `reference/api.md`。
2. 看 `reference/api.md` 里旧的源码版本到现在的提交（`git log <旧版本>..HEAD -- backend frontend/src`）。如果有新模块或者用法变了，并且用户常让 AI 操作它，就在 `plat.py` 里加对应的语义命令，然后更新上面的“命令”和“要点”。
3. 改了脚本的，跑 `scripts/test_plat.py`（账号）和 `scripts/test_library.py`（Library，都不联网），再用 `--env local` 跑一遍改到的命令。
4. 单独提交，提交信息末尾带 `#ignoreDeploy`（只改技能文件，不需要部署）。

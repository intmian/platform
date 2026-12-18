---
name: platform-ops
description: 用 CLI 直接读写线上 Platform 的数据，比如整理 Library（加作品、改信息、记状态、写备注）、查改任务、看账本和订阅。用户让 AI 代为操作线上数据时使用；写代码、改功能、本地调试时不要用。用户说“刷新平台操作技能”时也用它，按文末步骤更新。
---

# 线上数据操作

`scripts/plat.py` 用 API 令牌调线上后端接口。它只是接口的二次封装，能力不超过网页前端：令牌的权限默认跟随账号，账号能做的它都能做，账号没有的权限它也没有。

```bash
python3 .agents/skills/platform-ops/scripts/plat.py whoami
```

## 登录和切换账号

- 令牌在网页桌面右上角头像 → API 令牌 里生成。让用户自己在终端运行 `plat.py login`，把令牌粘贴进去（不回显），会保存到 `~/.config/platform-cli/config.json`。不要让用户把令牌贴进对话，也不要打印或读出配置文件内容。
- 每个用户名保存一份令牌，重新登录同名账号只更新该账号。旧版账号或首次登录的账号是默认账号，之后登录不会切换，除非加 `login --default`。
- 日常操作用主力账号。用户要求用 admin 时，在子命令前加 `-a admin`，不要为了单次操作更改默认账号。账号选择顺序为 `-a 用户名`、环境变量 `PLATFORM_TOKEN`、默认账号。用 `whoami` 确认实际身份，权限不足时不要自动换号。
- 自定义地址用 `login --base 地址`，随账号保存。`PLATFORM_API` 会覆盖保存的地址。用 `PLATFORM_TOKEN` 时不继承默认账号的地址，访问自定义地址要一并设置 `PLATFORM_API`。
- `logout` 只移除本机保存的令牌，不会吊销线上令牌或清除环境变量。退出默认账号后不会自动切换到其他账号，需用 `use` 指定或用 `-a` 临时选择。
- `whoami` 报“身份无效”：令牌错了、过期了或者被吊销了，让用户重新生成并 `login`。
- `--env local` 连本地后端（`platform-local` 技能里那个），用测试账号自动登录。新写法、拿不准的批量操作先在本地试。

## 规则

- 读：直接做，不用问。
- 写：线上数据写命令默认只预览、不执行。核对预览里的环境和用户名，把预览内容用大白话告诉用户，等用户确认后，再用同一账号加 `--yes` 执行。多账号时预览和执行都用 `-a 用户名` 固定账号。用户在请求里已经说清楚要改什么、改成什么的，也算确认过了。
- 批量写（一次超过 20 条）：先把完整清单给用户看。写成一个循环调用 `plat.py ... --yes` 的小脚本，或者 `from plat import Client, Library` 复用，每条都打印结果，出错就停下。
- 删除，或者大批改写已有数据：照 `platform-data` 技能的要求，先备份再问。日常少量修改不用备份。
- 执行过的写操作，CLI 会在本机记一份（`~/.local/state/platform-cli/writes-YYYYMM.jsonl`，含改前的整条数据）。需要改回去时从这里找原值，不在数据库里另存快照。
- 预览里出现“已有同名作品”之类的提醒，要先告诉用户。

## 命令

```bash
plat() { python3 .agents/skills/platform-ops/scripts/plat.py "$@"; }   # zsh 不会拆分 $P，用函数
plat accounts [--json]                       # 列出本机账号和默认账号，不联网
plat login --default                         # 登录主力账号并设为默认
plat -a admin login                          # 登录 admin，校验令牌确实属于 admin
plat use 用户名                               # 更改默认账号
plat whoami                                  # 联网查看当前身份和权限
plat -a admin whoami                         # 仅这条命令用 admin，call/post/library 同样适用
plat logout                                  # 退出默认账号
plat logout 用户名 [用户名 ...]               # 退出指定的一个或多个账号
plat logout --all                            # 退出本机所有账号
plat library groups                          # Library 分组
plat library list [-q 关键字] [-s 状态] [--json]   # 状态：等待/进行中/已完成/搁置/放弃/归档/鸽了
plat library show <ID> [--notes]             # 完整数据（--notes 连私人备注）
plat library add "标题" --category 游戏 --author .. --year 2024 [--remark ..] [--todo 等待原因]
plat library set <ID> author=.. year=.. category=.. remark=.. favorite=1 title=..
plat library status <ID> 进行中 [-c 原因]    # 只有“等待”“搁置”会记原因
plat library note <ID> "备注内容"             # 加到当前周目
plat call todone getDirTree                   # 通用：任意服务命令
plat post /misc/money/book/list               # 通用：任意平台接口
```

通用的 `call`、`post` 按命令名判断读写：`get`/`list`/`search`/`check` 开头的命令，以及以 `/list`、`/get` 等结尾的路径，算只读，其余都要 `--yes`。请求体可以写成 `@文件.json`，也可以用 `-` 从标准输入读。

接口的参数和返回结构见 `reference/api.md`（自动生成，可能比代码旧，对不上时以源码为准）。

## Library 要点

完整的产品规则在 `frontend/src/todone/AGENTS.md`，数据结构在 `frontend/src/todone/net/protocal.ts`。下面这些已经封装在 CLI 里，自己用通用层改的时候要守住：

- 一个作品是一个 Task，`Task.Note` 里存 `LibraryExtra` JSON。作品放在 Library 分组下名为 `_library_items_` 的子分组里。
- 当前状态不存字段，看最新一条状态日志（`type=0`）推导。改状态是往当前周目的 `logs` 末尾追加一条，标为“已完成”时还要写周目的 `endTime`。`updatedAt` 跟着最新一条非备注、非时间线截止的日志走；只改信息不动它。
- 私人备注在 `library_notes` 表（`createLibraryNote` 等命令），按周目的 `id` 归属，绝不写进 `Task.Note`。
- 评分要同时写评分日志和 `library_score_details` 两处，CLI 还没封装。用户要打分时，建议在网页上打；一定要用 CLI 的话，先读懂 `LibraryDetail.tsx` 的写法，并在本地试过。
- 用 `changeTask` 时要传完整的 Task（先读出来再改），只改需要改的字段，不要顺手“清理”旧字段。

## 通用层的坑

- 后端出错只回 `svr error`，多半是参数不对，或者服务刚重启。服务重启后先调一次 `getDirTree`，CLI 的 Library 命令会自动先调。
- 在新的子分组里建任务之前，先对它调一次 `getTasks`，详见 `backend/AGENTS.md`。
- D1 按读取的行数计费。不要为了找一条数据反复全量 `getTasks`，一次读出来在本地筛。

## 刷新技能

只在用户要求时做，平时改代码不用管这个技能。

1. 运行 `python3 .agents/skills/platform-ops/scripts/gen_catalog.py`，重新生成 `reference/api.md`。
2. 看 `reference/api.md` 里旧的源码版本到现在的提交（`git log <旧版本>..HEAD -- backend frontend/src`）。如果有新模块或者用法变了，并且用户常让 AI 操作它，就在 `plat.py` 里加对应的语义命令，然后更新上面的“命令”和“要点”。
3. 改了 `plat.py` 的，用 `--env local` 跑一遍改到的命令。
4. 单独提交，提交信息末尾带 `#ignoreDeploy`（只改技能文件，不需要部署）。

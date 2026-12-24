---
name: platform-ops
description: 用 Platform CLI 查询和操作线上数据，包括 Library 娱乐库（图书、影视、游戏、周目、评分、封面、备注）、家庭记账和对账、Todone 任务和例行清单、订阅、日报、桌面等。查平台操作方法、接口或刷新平台操作技能时也用。开发和本地调试另见 platform-local。
---

# Platform 操作指南

先按任务读对应指南。日常操作只需要本目录的 `scripts/`、`reference/` 和本文件。Python 3.9+，只有处理封面需要 Pillow。以下命令在项目根目录运行，单独使用时把路径换成技能的实际位置。

```bash
plat() { python3 .agents/skills/platform-ops/scripts/plat.py "$@"; }
plat guide                     # 离线查看本页
plat guide library             # 读一个模块，也可直接打开对应的 Markdown
plat guide money 本金          # 只看包含关键词的段落
plat guide api record/update   # 找请求、响应类型
plat guide api ReconciliationEntry
plat money set -h              # 以命令帮助为准
```

## 按任务找入口

| 用户要做的事 | 先读 | 从这里开始 |
|---|---|---|
| 找作品、看全库时间线、统计、登记、改周目、评分、封面或私人备注 | [library](reference/library.md) | `plat library list -q 标题`、`plat library stats` |
| 查资产、对账、记事件、看差额和建议 | [money](reference/money.md) | `plat money books`、`plat money dashboard` |
| 找目录、任务、关注、收藏、完成或移动任务 | [todone](reference/todone.md) | `plat call todone getDirTree` |
| 查周期、勾选、提前完成、暂停例行事项 | [routine](reference/routine.md) | `plat call todone getRoutine '{"DirID":1,"GroupID":2}'` |
| 查订阅流量、到期、缓存、手动巡检或换分享链接 | [subscription](reference/subscription.md) | `plat post /misc/subscription/list` |
| 日报、来源名单、桌面、账号、脚本、管理、AI 和文件 | [platform](reference/platform.md) | `plat call auto getReportList` |
| 查底层命令、路径、参数、返回值、嵌套类型 | [api](reference/api.md) | `plat guide api getOverview` |

## 账号与环境

- `plat whoami` 查看当前身份和权限，`plat accounts` 离线列出本机账号。权限跟随账号，也可能被令牌收窄。用户指定账号时用 `plat -a admin ...`，预览和执行保持同一账号。权限不足时不要自行换号。
- 网页桌面头像 → API 令牌。让用户在终端运行 `plat login` 并粘贴令牌，不回显。令牌存于 `~/.config/platform-cli/config.json`，不要在对话中索要或展示令牌或配置文件。身份无效时重新生成并登录。
- 首个账号为默认账号，之后用 `login --default` 或 `use 用户名` 切换。`logout [用户名 ...]` 或 `logout --all` 仅移除本机凭据，退出默认账号后不自动换号。
- 选择顺序为 `-a 用户名`、`PLATFORM_TOKEN`、默认账号。自定义地址用 `login --base 地址` 随账号保存，更新令牌时要重写。`PLATFORM_API` 临时覆盖。环境变量令牌不继承账号的地址。
- 默认线上。`plat --env local ...` 连本地测试后端，默认 127.0.0.1:8080，地址覆盖用 `PLATFORM_LOCAL_API`。自动读取项目测试密码，独立使用可设 `PLATFORM_USER` 和 `PLATFORM_PWD`。

## 读写约定

- 查询直接做。用专用命令处理业务规则，没封装的操作用 `call`、`post`。只读问题不必先登录测试环境。
- 写入先不带 `--yes` 看预览。核对环境、账号、目标和影响。用户已明确指定的日常操作，预览符合要求就直接加 `--yes`，不用再问一遍。只有目标不明确、发现冲突或有额外影响时才具体问。注意区分 CLI 的执行开关和业务动作（例如确认一整期账）。
- 删除、批量改写已有生产数据或破坏性变更，先按项目的 `platform-data` 备份再问。技能独立使用且没有备份能力时，先完成查询和预览，说明还需要哪份备份。新增、日常少量编辑按上条处理。一次超过 20 条先给完整清单，逐条打印结果，出错就停，避免整批重复执行。
- 实际写入日志在 `~/.local/state/platform-cli/writes-YYYYMM.jsonl`。修改作品、私人备注或对账记录时可查改前值。通用命令只记请求和结果码，不保证有旧值。日志含私人信息，不要整份贴出。

## 通用接口

```bash
plat call todone getTasks '{"ParentDirID":1,"GroupID":2,"SubGroupID":3,"ContainDone":true}'
plat post /misc/money/book/list
plat post /misc/money/record/update @request.json
```

`call 服务 命令` 自动补 UserID。`post 路径` 不用加 /api。可传 JSON、`@文件` 或 `-` 从标准输入读。一般响应看 `code`、`msg`、`data`，有 `Suc` 的还要看业务结果。非零 code 会以失败退出。写入超时先回读再决定重试。

通用层按名称判断读写。RPC 的 get/list/search/check 前缀、HTTP 的 list/get/get_all/search/check/capability/models/usage 末段、服务列表和账本导出直接读。订阅 check 会更新检查结果，记账 compute 会保存记录，都按写处理。未知操作默认预览。接口目录由源码生成，可能滞后，发现不一致先看实际响应和版本。

## 刷新技能（仅用户要求时）

1. 在项目里看 `reference/api.md` 标注的旧版本，查 `git log <旧版本>..HEAD -- backend frontend/src`。核对命令、权限、默认值和前端计算规则，更新受影响的指南和常用命令。
2. 运行 `python3 .agents/skills/platform-ops/scripts/gen_catalog.py`，检查 API 目录差异，勿手改生成文件。
3. 运行 `python3 -m unittest discover -s .agents/skills/platform-ops/scripts`。改了联网行为再按 `platform-local` 用独立测试数据验证并清理。
4. 仅改技能时单独提交，提交信息末尾带 `#ignoreDeploy`。

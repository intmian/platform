# Platform

个人项目：作者就是唯一用户，自己写、自己用。没有线上值班，发布可以很随意；但有几份长期积累的数据很重要，要认真对待。

## Codex 与 Claude Code 共用

- 本文件和各模块目录下的 `AGENTS.md` 两边都会读；没有 `CLAUDE.md`，也不要再加（Claude 只要发现 `CLAUDE.md` 就不读 `AGENTS.md` 了）。
- 技能放在 `.agents/skills/`：Codex 直接读取；Claude Code 通过 `.claude/skills` 软链读取，clone 后运行一次 `scripts/link-agent-skills.sh`（Windows 用 `.bat`）。
- 写指令和技能时保持工具中立：技能 frontmatter 只用 `name`、`description`，提到浏览器、预览等能力时两边都要能用。只给某一个工具的配置放在它自己的目录（`.claude/settings.json`、`.claude/launch.json` 只对 Claude Code 生效）。
- Codex 只加载从仓库根目录到当前工作目录路径上的 `AGENTS.md`，所以下面列出了模块笔记的位置，改模块前要主动去读。

## 项目地图

- `frontend/`：Vite + React + antd 5。`src/shell` 是外壳（锁屏登录、桌面、底部横条、⌘K、应用保活），所有路径都经过它；各应用登记在 `src/shell/apps.tsx`，按模块分目录（`src/todone` 里同时有普通任务板、Library 娱乐库和例行清单，另有 `src/money`、`src/subscription`、`src/admin` ……）。
- `backend/`：Go + Gin，入口 `backend/main/main.go`。RPC 服务在 `backend/services/*`，平台自带的接口（登录、配置、AI、记账、订阅）在 `backend/platform/`。
- `backend/mian_go_lib`：子模块，属于本项目，但有独立的 Git 历史，改了要单独提交并更新父仓库的引用。
- `workers/ai-proxy-vercel`：AI 请求转发函数，部署在 Vercel 新加坡，让香港服务器访问 OpenAI 等服务。
- `workers/ai-proxy`：旧的 Cloudflare 版转发 Worker，已下线（公网入口关闭，代码保留），原因见目录下 `AGENTS.md`。
- `plan/`、`docs/plan/`：规划和历史资料，不代表当前实现。
- 改某个模块前先读它目录下的 `AGENTS.md`（如果有），里面是拍过板的产品决定和不明显的坑：`backend/`、`frontend/`、`frontend/src/todone/`、`frontend/src/money/`、`frontend/src/subscription/`。

## 数据（唯一的硬线）

重要数据在生产环境：Todone 的 D1（任务、Library、例行清单都在里面）和服务器上的 sqlite（记账、订阅、配置、账号）。

- 只新增表、字段或数据，可以直接做（后端启动时会自动迁移）。
- 要改写、删除生产数据，或者做破坏性的 schema 变更，先加载 `platform-data` 技能，备份后问我。
- 本地开发连的是测试库，可以随便造数据、随便删，见 `platform-local` 技能。
- 让 AI 直接操作线上数据（整理 Library 等），用 `platform-ops` 技能里的 CLI：靠 API 令牌，写操作先预览。

## 发布

- 生产是前后端分离部署：前端构建产物由 Caddy 直接对外提供（含 SPA 回落到 `index.html`；配置不在仓库里），后端只提供 API。后端里 `use_front` 托管前端的代码是历史遗留，没在用，不用为它改东西。
- push 到 master 会自动构建并部署；这次推送的最后一条提交信息里带 `#ignoreDeploy` 就整次跳过（只看最后一条：以前看全部，别的会话的文档提交搭车会把代码部署一起跳过）。只改文档、AI 配置这类不需要部署的提交带上它；其他提交信息里连提都别提这个词，写了就会被跳过。
- 让提交、推送就直接做，不用盯着 CI 跑完，也不用做线上检查，除非我要求。

## 常用命令

- 前端：`npm --prefix frontend run dev`（地址用 `localhost:5173`）、`cd frontend && npx vite build`、`npx tsc --noEmit -p .`。tsc 目前本来就有约 29 个旧错误，只看新增的。
- 后端：`cd backend && GOWORK=$(pwd)/go.work go build ./...`、`go test ./...`。本地跑后端见 `platform-local` 技能。

## 关于我

- 专业后端工程师。后端的设计和取舍按同行的方式直接讲，不用铺垫基础。
- 前端代码能看懂，但复杂用法不熟（类型体操、绕的 hook 组合、状态管理技巧、CSS 偏门写法）。前端优先写得直白好读；确实要用不直观的写法时，用一两句话说明它在做什么、为什么需要。
- UI、视觉和交互设计不是我的专业：我说不出专业的描述，也未必能提前想到好方案，但看到实物能判断好不好用。所以这部分由你主导，见下面的协作方式。

## 理解我的需求

- 我说的往往是我想到的一种做法，或者我看到的表面现象，不一定是真正要的东西。先想清楚我为什么要这个、想解决什么问题，再决定怎么做。
- 字面要求和真实意图有出入，或者有明显更好的做法时，直接说出来并给出你的建议，不要闷头照字面做，也不要自作主张换成别的。
- 我经常用语音输入，会有口头语、错别字和不准确的术语（尤其是前端和设计方面的词）。按上下文理解意思，不要抠字眼。
- 意图确实拿不准、而且猜错代价不小的时候才问；问就问具体的选择，不要让我把需求重新讲一遍。

## 协作方式

- 用中文交流。
- 涉及产品、交互、数据结构的决定，先和我对齐再动手；技术实现自己决定，不用问。
- 和我对齐 UI、交互时，用大白话讲我会看到什么、怎么操作，并给出你推荐的方案和理由，不要丢一堆设计术语或者几个选项让我自己挑。能做出来直接看的，就做出来给我看。
- UI 和交互要有自己的设计和判断，在保持现有风格的前提下可以大胆一点。
- 测多少、怎么验证，自己判断。
- 只在 `AGENTS.md` 里记代码看不出来的东西：拍过板的决定、踩过的坑、环境事实。同一个错误第二次出现再补一条，不要写操作流水。

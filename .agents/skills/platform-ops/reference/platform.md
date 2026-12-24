# 其他平台操作

## 日报与来源名单

```bash
plat call auto getReportList
plat call auto getReport '{"DayString":"2026-12-24"}'
plat guide api DayReport
plat guide api setMediaMarks
```

通常需要 admin 或 auto.report。按 data.List 找日期，再看 data.Suc、Report 和 MediaMarks。日报有摘要、新闻和关键词分组，旧数据可能只有 GoogleNews。getWholeReport 是旧汇总页。generateReport 会触发生成，查已有结果时直接 getReport。getSharedReport 供带日期签名的分享链接使用。

来源名单全局共享，影响旧日报显示。setMediaMarks 需 admin 或 auto 权限，传 Marks 完整数组，元素如 `{"match":"example.com","label":"谣媒"}`。先取现有名单再改，保留其余项。标签只有枪媒、谣媒。域名匹配包含子域名，其他按来源名称包含匹配。区分用户标记和模型推测。

## 桌面

`plat post /misc/home/get` 返回 Version、UpdatedAt（毫秒）、Layout。快捷方式、排列和壁纸都在每个用户的同一份布局里。用 `plat post /misc/home/set @layout.json` 提交原 Version 和完整 Layout。版本冲突 code=2，data 带服务器当前布局，重新合并，不能拿旧布局直接递增版本重试。Layout 为空会清空布局。

## 账号与服务

`plat accounts` 管本机令牌，`plat whoami` 查当前权限。网页 API 令牌管理接口只接受登录 cookie。`account` 服务是平台账号管理，和 CLI 本机账号分开，部分接口无权限也可能返回空，先核对身份。

`plat post /admin/services` 查服务列表，`/admin/system/usage` 看资源，`/admin/log/get` 查日志。管理接口需要 admin，部分直接返回 JSON。启动服务后回读列表核对。配置 `/cfg/plat/get`、`/cfg/服务/get` 和存储接口可能含口令或令牌，输出仅取需要的字段。设置前先取旧配置核对范围，cfg 的 set 只传目标 key 和 val。

## 脚本、AI 和文件

- `plat call cmd getTools` 查看工具，getToolScript 查看内容，getEnvs、getEnv 查看环境。getTasks、getTask 查询运行实例和输出。这里的任务与 Todone 无关。部分参数拼作 EvnID，以 `plat guide api getTasks` 为准。runEnv、stopTask、taskInput 会影响运行中的程序。
- `/misc/ai/run` 按已配置的 action 和 payload 发送请求，`/misc/ai/transcribe` 做语音转写，`/misc/ai/transcribe/capability` 查看能力。调用模型或队列测试可能收费。只查看能力时不用发起推理。
- `/misc/r2-presigned-url` 申请上传 URL，实际还要上传文件。Library 封面用专用命令。通用 post 只发 JSON，GET、SSE、WebSocket 以及转写等 multipart 表单接口仅供查阅。

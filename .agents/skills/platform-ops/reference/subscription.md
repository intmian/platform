# 订阅

这里管理的是上游订阅链接、流量、到期和转发缓存。按登录用户隔离，普通用户即可用。路径均在 /misc/subscription 下。

## 查看

```bash
plat post /misc/subscription/list
plat guide api subscriptionListItem
```

按 data.items 的 name 找唯一 id。查看 trafficSummary、usagePercent、expireAt、expireRemainDays、lastCheckAt、lastCheckStatus、lastError，检查为空时说明无数据。cacheEnabled 表示允许缓存，cacheAvailable 和 cachedAt 才能说明有无可用副本。只汇报用户要的字段，原始响应含上游和分享地址。

## 更新、巡检、分享

```bash
plat post /misc/subscription/check '{"id":"实际ID"}'
plat post /misc/subscription/update @subscription.json
plat post /misc/subscription/rotate '{"id":"实际ID"}'
```

- 查上次状态用 list。要求立即巡检时才用 check，会请求上游并更新检查结果，按写命令预览后加 --yes。返回看 data.item，还要看业务状态。
- create 传 name、upstreamUrl、workerForwardUrl、workerForwardEnabled、monitorEnabled、cacheEnabled。update 在此基础上带 id，先从 list 取原值，只改需要的字段。改上游、Worker 地址、转发开关或缓存开关会清掉旧缓存。delete 传 id。
- shareUrl 是相对路径，拼接站点 origin（去掉 /api）。rotate 换令牌，旧链接失效。匿名下载 GET /share-link/用户名/令牌 每次会请求上游，不能当作无副作用的状态查询。
- 上游需返回 2xx 且能解析流量和到期信息。优先看 subscription-userinfo 头，再看正文的 Traffic 和 Expire。开启缓存时失败会回退上次可用副本，响应头 X-Subscription-Cache 为 HIT。

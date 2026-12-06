# 接口目录（自动生成，勿手改）

由 `scripts/gen_catalog.py` 于 2026-12-06 从源码 `d572327` 生成。目录可能比代码旧：对不上时以源码为准，刷新方法见 SKILL.md。

## 服务 `account`（7 个命令）

调用：`plat.py call account <命令> '<json>'`（UserID 自动补）。

### `register`

来源：`backend/services/account/share/def.go`

```go
type RegisterReq struct {
	Account string
}
type RegisterRet struct {
	Suc bool
}
```

### `deregister`

来源：`backend/services/account/share/def.go`

```go
type DeregisterReq struct {
	Account string
}
type DeregisterRet struct {
	Suc bool
}
```

### `checkToken`

来源：`backend/services/account/share/def.go`

```go
type CheckTokenReq struct {
	Account string
	Pwd     string
}
type CheckTokenRet struct {
	Pers []share2.Permission
}
```

### `delToken`

来源：`backend/services/account/share/def.go`

```go
type DelTokenReq struct {
	Account string
	TokenID int
}
type DelTokenRet struct {
	Suc bool
}
```

### `changeToken`

来源：`backend/services/account/share/def.go`

```go
type ChangeTokenReq struct {
	Account string   `json:"account,omitempty"`
	TokenID string   `json:"tokenID,omitempty"`
	Pers    []string `json:"pers,omitempty"`
}
type ChangeTokenRet struct {
	Suc bool
}
```

### `createToken`

来源：`backend/services/account/share/def.go`

```go
type CreateTokenReq struct {
	Account string
	Pwd     string
	Pers    []share2.Permission
}
type CreateTokenRet struct {
	TokenID int
	Suc     bool
}
```

### `getAllAccount`

来源：`backend/services/account/share/def.go`

```go
type GetAllAccountReq struct {}
type GetAllAccountRet struct {
	Accounts map[string]map[string][]share2.Permission
}
```

## 服务 `auto`（5 个命令）

调用：`plat.py call auto <命令> '<json>'`（UserID 自动补）。

### `getReport`

来源：`backend/services/auto/msg.go`

```go
type GetReportReq struct {
	DayString string
}
type GetReportRet struct {
	Suc    bool
	Report mods.DayReport
}
```

### `getWholeReport`

来源：`backend/services/auto/msg.go`

```go
type GetWholeReportReq struct {
}
type GetWholeReportRet struct {
	Suc    bool
	Report mods.WholeReport
}
```

### `getReportList`

来源：`backend/services/auto/msg.go`

```go
type GetReportListReq struct {
}
type GetReportListRet struct {
	Suc  bool
	List []string
}
```

### `generateReport`

来源：`backend/services/auto/msg.go`

```go
type GenerateReportReq struct {
}
type GenerateReportRet struct {
	Suc bool
}
```

### `getSharedReport`

来源：`backend/services/auto/msg.go`

```go
type GetSharedReportReq struct {
	DayString string
	Token     string
}
type GetSharedReportRet struct {
	Suc    bool
	Report mods.DayReport
}
```

## 服务 `cmd`（16 个命令）

调用：`plat.py call cmd <命令> '<json>'`（UserID 自动补）。

### `createTool`

来源：`backend/services/cmd/msg.go`

```go
type CreateToolReq struct {
	Name string
	Typ  int
}
type CreateToolRet struct {
	Suc    bool
	ToolID string
}
```

### `updateTool`

来源：`backend/services/cmd/msg.go`

```go
type UpdateToolReq struct {
	ToolID  string
	Name    string
	Content string
}
type UpdateToolRet struct {
	Suc bool
}
```

### `getTools`

来源：`backend/services/cmd/msg.go`

```go
// 没找到同名 Req/Ret 结构体，去来源文件看
```

### `getToolScript`

来源：`backend/services/cmd/msg.go`

```go
type GetToolScriptReq struct {
	ToolID string
}
type GetToolScriptRet struct {
	Script string
}
```

### `createEnv`

来源：`backend/services/cmd/msg.go`

```go
type CreateEnvReq struct {
}
type CreateEnvRet struct {
	Suc   bool
	EnvID uint32
}
```

### `getEnvs`

来源：`backend/services/cmd/msg.go`

```go
type GetEnvsReq struct {
}
type GetEnvsRet struct {
	EnvData []WebEnvData
}
```

### `getEnv`

来源：`backend/services/cmd/msg.go`

```go
type GetEnvReq struct {
	EnvID uint32
}
type GetEnvRet struct {
	EnvData  run.EnvData
	AllFiles []string
}
```

### `getFile`

来源：`backend/services/cmd/msg.go`

```go
type GetFileReq struct {
	EnvID    uint32
	FileName string
}
type GetFileRet struct {
	Content string
}
```

### `setFile`

来源：`backend/services/cmd/msg.go`

```go
type SetFileReq struct {
	EnvID    uint32
	FileName string
	Content  string
}
type SetFileRet struct {
}
```

### `setEnv`

来源：`backend/services/cmd/msg.go`

```go
type SetEnvReq struct {
	EnvID      uint32
	params     []string
	note       string
	bindToolID string
}
type SetEnvRet struct {
}
```

### `runEnv`

来源：`backend/services/cmd/msg.go`

```go
type RunEnvReq struct {
	EnvID  uint32
	ToolID string
	Params []string
}
type RunEnvRet struct {
}
```

### `getTasks`

来源：`backend/services/cmd/msg.go`

```go
type GetTasksReq struct {
	EvnID uint32
}
type GetTasksRet struct {
	TaskData []struct {
		TaskIndex int
		Status    run.TaskStatus
	}
}
```

### `getTask`

来源：`backend/services/cmd/msg.go`

```go
type GetTaskReq struct {
	EnvID     uint32
	TaskIndex int
	LastIndex int
}
type GetTaskRet struct {
	IOs    []run.TaskIO
	Status run.TaskStatus
}
```

### `stopTask`

来源：`backend/services/cmd/msg.go`

```go
type StopTaskReq struct {
	EvnID     uint32
	TaskIndex int
}
type StopTaskRet struct {
}
```

### `taskInput`

来源：`backend/services/cmd/msg.go`

```go
type TaskInputReq struct {
	EvnID     uint32
	TaskIndex int
	Content   string
}
type TaskInputRet struct {
}
```

### `deleteTool`

来源：`backend/services/cmd/msg.go`

```go
type DeleteToolReq struct {
	ToolID string
}
type DeleteToolRet struct {
	Suc bool
}
```

## 服务 `todone`（33 个命令）

调用：`plat.py call todone <命令> '<json>'`（UserID 自动补）。

### `getDirTree`

来源：`backend/services/todone/msg.go`

```go
type GetDirTreeReq struct {
	UserID string
}
type GetDirTreeRet struct {
	DirTree protocol.PDirTree
}
```

### `moveDir`

来源：`backend/services/todone/msg.go`

```go
type MoveDirReq struct {
	UserID string
	DirID  uint32
	TrgDir uint32 // 放在哪个目录下

	AfterID uint32
}
type MoveDirRet struct {
	Index float32
}
```

### `moveGroup`

来源：`backend/services/todone/msg.go`

```go
type MoveGroupReq struct {
	UserID      string
	GroupID     uint32
	ParentDirID uint32
	TrgDir      uint32 // 放在哪个目录下

	AfterID uint32
}
type MoveGroupRet struct {
	Index float32
}
```

### `createDir`

来源：`backend/services/todone/msg.go`

```go
type CreateDirReq struct {
	UserID      string
	ParentDirID uint32
	AfterID     uint32
	Title       string
	Note        string
}
type CreateDirRet struct {
	DirID uint32
	Index float32
}
```

### `changeDir`

来源：`backend/services/todone/msg.go`

```go
type ChangeDirReq struct {
	UserID string
	DirID  uint32
	Title  string
	Note   string
}
type ChangeDirRet struct {
}
```

### `delDir`

来源：`backend/services/todone/msg.go`

```go
type DelDirReq struct {
	UserID string
	DirID  uint32
}
type DelDirRet struct {
}
```

### `delGroup`

来源：`backend/services/todone/msg.go`

```go
type DelGroupReq struct {
	UserID    string
	ParentDir uint32
	GroupID   uint32
}
type DelGroupRet struct {
}
```

### `createGroup`

来源：`backend/services/todone/msg.go`

```go
type CreateGroupReq struct {
	UserID    string
	Title     string
	Note      string
	ParentDir uint32
	AfterID   uint32
	GroupType int
}
type CreateGroupRet struct {
	GroupID uint32
	Index   float32
}
```

### `changeGroup`

来源：`backend/services/todone/msg.go`

```go
type ChangeGroupReq struct {
	UserID      string
	ParentDirID uint32
	GroupID     uint32
	Title       string
	Note        string
}
type ChangeGroupRet struct {
}
```

### `getSubGroup`

来源：`backend/services/todone/msg.go`

```go
type GetSubGroupReq struct {
	UserID      string
	ParentDirID uint32
	GroupID     uint32
}
type GetSubGroupRet struct {
	SubGroups []protocol.PSubGroup
}
```

### `getTask`

来源：`backend/services/todone/msg.go`

```go
type GetTaskReq struct {
	DirID      uint32
	GroupID    uint32
	SubGroupID uint32
	UserID     string
	TaskID     uint32
}
type GetTaskRet struct {
	Task protocol.PTask
}
```

### `changeTask`

来源：`backend/services/todone/msg.go`

```go
type ChangeTaskReq struct {
	DirID      uint32
	GroupID    uint32
	SubGroupID uint32
	UserID     string
	Data       protocol.PTask
}
type ChangeTaskRet struct {
}
```

### `createTask`

来源：`backend/services/todone/msg.go`

```go
type CreateTaskReq struct {
	UserID     string
	DirID      uint32
	GroupID    uint32
	SubGroupID uint32
	ParentTask uint32
	Title      string
	Note       string
	AfterID    uint32
	Started    bool
	TaskType   int
}
type CreateTaskRet struct {
	Task protocol.PTask
}
```

### `delTask`

来源：`backend/services/todone/msg.go`

```go
type DelTaskReq struct {
	UserID     string
	DirID      uint32
	GroupID    uint32
	SubGroupID uint32
	TaskID     []uint32
}
type DelTaskRet struct {
}
```

### `createSubGroup`

来源：`backend/services/todone/msg.go`

```go
type CreateSubGroupReq struct {
	UserID      string
	ParentDirID uint32
	GroupID     uint32
	Title       string
	Note        string
	AfterID     uint32
}
type CreateSubGroupRet struct {
	SubGroupID uint32
	Index      float32
}
```

### `delSubGroup`

来源：`backend/services/todone/msg.go`

```go
type DelSubGroupReq struct {
	UserID      string
	ParentDirID uint32
	GroupID     uint32
	SubGroupID  uint32
}
type DelSubGroupRet struct {
}
```

### `getTasks`

来源：`backend/services/todone/msg.go`

```go
type GetTasksReq struct {
	UserID      string
	ParentDirID uint32
	GroupID     uint32
	SubGroupID  uint32
	ContainDone bool
}
type GetTasksRet struct {
	Tasks []protocol.PTask
}
```

### `changeSubGroup`

来源：`backend/services/todone/msg.go`

```go
type ChangeSubGroupReq struct {
	UserID      string
	ParentDirID uint32
	GroupID     uint32
	Data        protocol.PSubGroup
}
type ChangeSubGroupRet struct {
}
```

### `taskMove`

来源：`backend/services/todone/msg.go`

```go
type TaskMoveReq struct {
	UserID     string
	DirID      uint32
	GroupID    uint32
	SubGroupID uint32
	TaskIDs    []uint32

	TrgDir      uint32
	TrgGroup    uint32
	TrgSubGroup uint32

	TrgParentID uint32
	TrgTaskID   uint32

	After bool
}
type TaskMoveRet struct {
}
```

### `taskAddTag`

来源：`backend/services/todone/msg.go`

```go
type TaskAddTagReq struct {
	UserID     string
	DirID      uint32
	GroupID    uint32
	SubGroupID uint32
	TaskID     uint32
	Tag        string
}
type TaskAddTagRet struct {
}
```

### `taskDelTag`

来源：`backend/services/todone/msg.go`

```go
type TaskDelTagReq struct {
	UserID     string
	DirID      uint32
	GroupID    uint32
	SubGroupID uint32
	TaskID     uint32
	Tag        string
}
type TaskDelTagRet struct {
}
```

### `getLibraryNotes`

来源：`backend/services/todone/msg_library_note.go`

```go
type GetLibraryNotesReq struct {
	UserID string
	LibraryTaskScope
}
type LibraryTaskScope struct {
	DirID      uint32
	GroupID    uint32
	SubGroupID uint32
	TaskID     uint32
}
type GetLibraryNotesRet struct {
	Notes []protocol.PLibraryNote
}
```

### `createLibraryNote`

来源：`backend/services/todone/msg_library_note.go`

```go
type CreateLibraryNoteReq struct {
	UserID string
	LibraryTaskScope
	RoundID         string
	EventTime       time.Time
	Content         string
	ClientRequestID string
}
type LibraryTaskScope struct {
	DirID      uint32
	GroupID    uint32
	SubGroupID uint32
	TaskID     uint32
}
type CreateLibraryNoteRet struct {
	Note protocol.PLibraryNote
}
```

### `changeLibraryNote`

来源：`backend/services/todone/msg_library_note.go`

```go
type ChangeLibraryNoteReq struct {
	UserID string
	LibraryTaskScope
	NoteID    string
	EventTime time.Time
	Content   string
	Revision  uint32
}
type LibraryTaskScope struct {
	DirID      uint32
	GroupID    uint32
	SubGroupID uint32
	TaskID     uint32
}
type ChangeLibraryNoteRet struct {
	Note protocol.PLibraryNote
}
```

### `delLibraryNote`

来源：`backend/services/todone/msg_library_note.go`

```go
type DelLibraryNoteReq struct {
	UserID string
	LibraryTaskScope
	NoteID   string
	Revision uint32
}
type LibraryTaskScope struct {
	DirID      uint32
	GroupID    uint32
	SubGroupID uint32
	TaskID     uint32
}
type DelLibraryNoteRet struct {}
```

### `getLibraryScoreDetail`

来源：`backend/services/todone/msg_library_score_detail.go`

```go
type GetLibraryScoreDetailReq struct {
	UserID string
	LibraryTaskScope
	ScoreID string
}
type LibraryTaskScope struct {
	DirID      uint32
	GroupID    uint32
	SubGroupID uint32
	TaskID     uint32
}
type GetLibraryScoreDetailRet struct {
	Detail protocol.PLibraryScoreDetail
}
```

### `createLibraryScoreDetail`

来源：`backend/services/todone/msg_library_score_detail.go`

```go
type CreateLibraryScoreDetailReq struct {
	UserID string
	LibraryTaskScope
	ScoreID         string
	RoundID         string
	ClientRequestID string
	Detail          LibraryScoreDetailInput
}
type LibraryTaskScope struct {
	DirID      uint32
	GroupID    uint32
	SubGroupID uint32
	TaskID     uint32
}
type CreateLibraryScoreDetailRet struct {
	Detail protocol.PLibraryScoreDetail
}
```

### `changeLibraryScoreDetail`

来源：`backend/services/todone/msg_library_score_detail.go`

```go
type ChangeLibraryScoreDetailReq struct {
	UserID string
	LibraryTaskScope
	ScoreID  string
	Revision uint32
	Detail   LibraryScoreDetailInput
}
type LibraryTaskScope struct {
	DirID      uint32
	GroupID    uint32
	SubGroupID uint32
	TaskID     uint32
}
type ChangeLibraryScoreDetailRet struct {
	Detail protocol.PLibraryScoreDetail
}
```

### `getOverview`

来源：`backend/services/todone/msg_overview.go`

```go
type GetOverviewReq struct {
	UserID string
}
type GetOverviewRet struct {
	Groups       []OverviewGroup
	SubGroups    []OverviewSubGroup
	Tasks        []OverviewTask
	RoutineNodes []OverviewRoutineNode
	Favorites    []OverviewFavorite
}
```

### `setGroupFavorite`

来源：`backend/services/todone/msg_overview.go`

```go
type SetGroupFavoriteReq struct {
	UserID      string
	ParentDirID uint32
	GroupID     uint32
	SubGroupID  uint32 // 0 表示整个分组
	Favorite    bool
}
type SetGroupFavoriteRet struct {}
```

### `setTaskDone`

来源：`backend/services/todone/msg_overview.go`

```go
type SetTaskDoneReq struct {
	UserID     string
	DirID      uint32
	GroupID    uint32
	SubGroupID uint32
	TaskID     uint32
	Done       bool
}
type SetTaskDoneRet struct {}
```

### `getRoutine`

来源：`backend/services/todone/msg_routine.go`

```go
type GetRoutineReq struct {
	UserID  string
	DirID   uint32
	GroupID uint32
}
type GetRoutineRet struct {
	Nodes []protocol.PRoutineNode
}
```

### `saveRoutine`

来源：`backend/services/todone/msg_routine.go`

```go
type SaveRoutineReq struct {
	UserID   string
	DirID    uint32
	GroupID  uint32
	Nodes    []protocol.PRoutineNode
	DelTasks []RoutineDelTasks
}
type SaveRoutineRet struct {}
```

## HTTP 路由（平台自带接口）

调用：`plat.py post <路径> '<json>'`。`/admin/*` 需要 admin 权限；`/misc/api-token/*` 令牌调不了。

- `POST /login` → `login`（`backend/platform/admin_api.go:22`）
- `POST /logout` → `logout`（`backend/platform/admin_api.go:124`）
- `POST /check` → `check`（`backend/platform/admin_api.go:156`）
- `POST /admin/services` → `getServices`（`backend/platform/admin_api.go:268`）
- `POST /admin/service/:name/start` → `startService`（`backend/platform/admin_api.go:273`）
- `POST /admin/service/:name/stop` → `stopService`（`backend/platform/admin_api.go:297`）
- `POST /admin/storage/get` → `plat.stoWebPack.WebGet`
- `POST /admin/storage/set` → `plat.stoWebPack.WebSet`
- `POST /admin/storage/get_all` → `plat.stoWebPack.WebGetAll`
- `POST /admin/log/get` → `getLastLog`（`backend/platform/admin_api.go:321`）
- `POST /admin/system/usage` → `getSystemUsage`（`backend/platform/admin_api.go:337`）
- `GET /admin/system/usage/sse` → `getSystemUsageSSE`（`backend/platform/admin_api.go:427`）
- `POST /admin/bi_log/:table/search` → `searchBiLog`（`backend/platform/admin_api.go:552`）
  - 请求：`` Request ``
- `POST /misc/api-token/list` → `apiTokenList`（`backend/platform/api_token.go:278`）
- `POST /misc/api-token/create` → `apiTokenCreate`（`backend/platform/api_token.go:306`）
  - 请求：`` struct { Name string Permissions []string ExpireDays int } ``
- `POST /misc/api-token/update` → `apiTokenUpdate`（`backend/platform/api_token.go:364`）
  - 请求：`` struct { ID string Name string Permissions []string } ``
- `POST /misc/api-token/delete` → `apiTokenDelete`（`backend/platform/api_token.go:401`）
  - 请求：`` struct { ID string } ``
- `GET /share-link/:username/:token` → `shareLinkDownload`（`backend/platform/subscription.go:1117`）
- `POST /service/:name/:cmd` → `serviceHandle`（`backend/platform/svr_api.go:19`）
- `POST /debug/:name/:cmd` → `serviceDebugHandle`（`backend/platform/svr_api.go:78`）
- `POST /cfg/plat/set` → `cfgPlatSet`（`backend/platform/svr_api.go:116`）
- `POST /cfg/:svr/set` → `cfgServiceSet`（`backend/platform/svr_api.go:150`）
- `POST /cfg/:svr/:user/set` → `cfgServiceUserSet`（`backend/platform/svr_api.go:190`）
- `POST /cfg/plat/get` → `cfgPlatGet`（`backend/platform/svr_api.go:213`）
- `POST /cfg/:svr/get` → `cfgServiceGet`（`backend/platform/svr_api.go:227`）
- `POST /cfg/:svr/:user/get` → `cfgServiceUserGet`（`backend/platform/svr_api.go:246`）
- `POST /misc/ai/run` → `aiRun`（`backend/platform/ai_gateway.go:12`）
  - 请求：`` type aiRunReq struct { Action aiAction `json:"action"` Payload json.RawMessage `json:"payload"` } ``
- `POST /misc/ai/transcribe` → `aiTranscribe`（`backend/platform/ai_transcribe.go:34`）
- `POST /misc/ai/transcribe/capability` → `aiTranscribeCapability`（`backend/platform/ai_transcribe_realtime.go:175`）
- `GET /misc/ai/transcribe/realtime` → `aiTranscribeRealtime`（`backend/platform/ai_transcribe_realtime.go:84`）
- `POST /misc/ai/transcribe/bench` → `aiTranscribeBench`（`backend/platform/ai_transcribe_bench.go:81`）
- `POST /misc/ai/config/get` → `aiConfigGet`（`backend/platform/ai_config.go:31`）
- `POST /misc/ai/config/set` → `aiConfigSet`（`backend/platform/ai_config.go:44`）
- `POST /misc/ai/config/queue/test` → `aiQueueTest`（`backend/platform/ai_config.go:85`）
- `POST /misc/ai/config/provider/models` → `aiProviderModels`（`backend/platform/ai_config.go:63`）
  - 请求：`` struct { Provider share.AIProviderConfig `json:"provider"` } ``
- `POST /misc/gpt-rewrite` → `gptRewrite`（`backend/platform/svr_api.go:258`）
  - 请求：`` struct { Content string `json:"content"` } ``
- `POST /misc/r2-presigned-url` → `getR2PresignedURL`（`backend/platform/svr_api.go:339`）
  - 请求：`` struct { FileName string `json:"fileName"` FileType string `json:"fileType"` } ``
- `POST /misc/subscription/list` → `subscriptionList`（`backend/platform/subscription.go:1009`）
- `POST /misc/subscription/create` → `subscriptionCreate`（`backend/platform/subscription.go:1023`）
  - 请求：`` type subscriptionCreateReq struct { Name string `json:"name"` UpstreamURL string `json:"upstreamUrl"` WorkerForwardURL string `json:"workerForwardUrl"` WorkerForwardEnabled bool `json:"workerForwardEnabled"` MonitorEnabled bool `json:"monitorEnabled"` CacheEnabled bool `json:"cacheEnabled"` } ``
- `POST /misc/subscription/update` → `subscriptionUpdate`（`backend/platform/subscription.go:1042`）
  - 请求：`` type subscriptionUpdateReq struct { ID string `json:"id"` Name string `json:"name"` UpstreamURL string `json:"upstreamUrl"` WorkerForwardURL string `json:"workerForwardUrl"` WorkerForwardEnabled bool `json:"workerForwardEnabled"` MonitorEnabled bool `json:"monitorEnabled"` CacheEnabled bool `json:"cacheEnabled"` } ``
- `POST /misc/subscription/delete` → `subscriptionDelete`（`backend/platform/subscription.go:1061`）
  - 请求：`` type subscriptionDeleteReq struct { ID string `json:"id"` } ``
- `POST /misc/subscription/rotate` → `subscriptionRotate`（`backend/platform/subscription.go:1079`）
  - 请求：`` type subscriptionRotateReq struct { ID string `json:"id"` } ``
- `POST /misc/subscription/check` → `subscriptionCheck`（`backend/platform/subscription.go:1098`）
  - 请求：`` type subscriptionCheckReq struct { ID string `json:"id"` } ``
- `POST /misc/home/get` → `homeLayoutGet`（`backend/platform/home_layout.go:51`）
- `POST /misc/home/set` → `homeLayoutSet`（`backend/platform/home_layout.go:67`）
  - 请求：`` type homeLayoutSetReq struct { Version int Layout json.RawMessage } ``
- `POST /misc/money/book/list` → `moneyBookList`（`backend/platform/money_book_api.go:136`）
- `POST /misc/money/book/create` → `moneyBookCreate`（`backend/platform/money_book_api.go:150`）
  - 请求：`` type moneyBookCreateReq struct { Name string `json:"name"` } ``
- `POST /misc/money/book/update` → `moneyBookUpdate`（`backend/platform/money_book_api.go:168`）
  - 请求：`` type moneyBookUpdateReq struct { ID string `json:"id"` Name string `json:"name"` PrimaryBalanceAccountID string `json:"primaryBalanceAccountId"` Enabled bool `json:"enabled"` ViewerUsers []string `json:"viewerUsers"` } ``
- `POST /misc/money/book/delete` → `moneyBookDelete`（`backend/platform/money_book_api.go:185`）
  - 请求：`` type moneyBookDeleteReq struct { ID string `json:"id"` } ``
- `POST /misc/money/book/export-json` → `moneyBookExportJSON`（`backend/platform/money_book_api.go:201`）
  - 请求：`` type moneyBookExportReq struct { BookID string `json:"bookId"` } ``
- `POST /misc/money/book/import-json` → `moneyBookImportJSON`（`backend/platform/money_book_api.go:218`）
  - 请求：`` type moneyBookImportReq struct { Archive moneyBookArchive `json:"archive"` } ``
- `POST /misc/money/book/grant-dashboard` → `moneyBookGrantDashboard`（`backend/platform/money_book_api.go:236`）
  - 请求：`` type moneyBookGrantDashboardReq struct { BookID string `json:"bookId"` ViewerUsers []string `json:"viewerUsers"` } ``
- `POST /misc/money/item/list` → `moneyItemList`（`backend/platform/money_book_api.go:253`）
  - 请求：`` type moneyItemListReq struct { BookID string `json:"bookId"` } ``
- `POST /misc/money/item/update` → `moneyItemUpdate`（`backend/platform/money_book_api.go:270`）
  - 请求：`` type moneyItemUpdateReq struct { BookID string `json:"bookId"` Items []MoneyItem `json:"items"` } ``
- `POST /misc/money/record/create` → `moneyRecordCreate`（`backend/platform/money_book_api.go:287`）
  - 请求：`` type moneyRecordCreateReq struct { BookID string `json:"bookId"` Date string `json:"date"` CopyFromRecordID string `json:"copyFromRecordId"` } ``
- `POST /misc/money/record/get` → `moneyRecordGet`（`backend/platform/money_book_api.go:305`）
  - 请求：`` type moneyRecordReq struct { BookID string `json:"bookId"` RecordID string `json:"recordId"` } ``
- `POST /misc/money/record/update` → `moneyRecordUpdate`（`backend/platform/money_book_api.go:322`）
  - 请求：`` type moneyRecordUpdateReq struct { BookID string `json:"bookId"` Record ReconciliationRecord `json:"record"` } ``
- `POST /misc/money/record/delete` → `moneyRecordDelete`（`backend/platform/money_book_api.go:339`）
  - 请求：`` type moneyRecordReq struct { BookID string `json:"bookId"` RecordID string `json:"recordId"` } ``
- `POST /misc/money/record/compute` → `moneyRecordCompute`（`backend/platform/money_book_api.go:355`）
  - 请求：`` type moneyRecordReq struct { BookID string `json:"bookId"` RecordID string `json:"recordId"` } ``
- `POST /misc/money/record/confirm` → `moneyRecordConfirm`（`backend/platform/money_book_api.go:372`）
  - 请求：`` type moneyRecordReq struct { BookID string `json:"bookId"` RecordID string `json:"recordId"` } ``
- `POST /misc/money/record/list` → `moneyRecordList`（`backend/platform/money_book_api.go:390`）
  - 请求：`` type moneyRecordListReq struct { BookID string `json:"bookId"` } ``
- `POST /misc/money/dashboard/get` → `moneyDashboardGet`（`backend/platform/money_book_api.go:407`）
  - 请求：`` type moneyDashboardReq struct { BookID string `json:"bookId"` } ``
- `POST /misc/money/import/excel/preview` → `moneyImportExcelPreview`（`backend/platform/money_book_api.go:426`）
  - 请求：`` type moneyImportExcelPreviewReq struct { BookID string `json:"bookId"` FileName string `json:"fileName"` FileBase64 string `json:"fileBase64"` } ``
- `POST /misc/money/import/excel/confirm` → `moneyImportExcelConfirm`（`backend/platform/money_book_api.go:443`）
  - 请求：`` type moneyImportExcelConfirmReq struct { BookID string `json:"bookId"` PreviewID string `json:"previewId"` } ``

## 附：protocol 类型

```go
type PDirTree struct {
	RootDir     PDir
	ChildrenDir []PDirTree
	ChildrenGrp []PGroup
}

type PLibraryNote struct {
	ID        string
	TaskID    uint32
	RoundID   string
	EventTime time.Time
	Content   string
	Revision  uint32
	CreatedAt time.Time
	UpdatedAt time.Time
}

type PLibraryScoreDetail struct {
	ID            string
	TaskID        uint32
	RoundID       string
	Mode          string
	Comment       string
	ObjScore      *PLibraryScoreDimension
	SubScore      *PLibraryScoreDimension
	InnovateScore *PLibraryScoreDimension
	Revision      uint32
	CreatedAt     time.Time
	UpdatedAt     time.Time
}

type PRoutineNode struct {
	Kind       uint8
	NodeID     uint32
	SubGroupID uint32
	Folder     bool
	Optional   bool
	Temp       bool
	Paused     bool
	Rule       string
	Mark       string
	PrevMark   string
}

type PSubGroup struct {
	ID    uint32
	Title string
	Note  string
	Index float32
}

type PTask struct {
	ID       uint32
	Title    string
	Note     string
	Index    float32
	Tags     []string
	Done     bool
	ParentID uint32

	TaskType int
	Started  bool // 是否开始
	BeginTime time.Time
	EndTime time.Time
	Wait4   string
}

type PDir struct {
	ID    uint32
	Title string
	Note  string
	Index float32
}

type PGroup struct {
	ID    uint32
	Title string
	Note  string
	Index float32
	Type  int
}

type PLibraryScoreDimension struct {
	Value      uint8
	Adjustment int8
	Comment    string
}
```

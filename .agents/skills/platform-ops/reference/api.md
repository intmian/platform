# 接口目录（自动生成，勿手改）

由 `scripts/gen_catalog.py` 于 2026-12-25 从源码 `2c6212e` 生成。目录可能比代码旧：对不上时以源码为准，刷新方法见 SKILL.md。

RPC 按命令名查 Req、Ret，平台接口按路径查。JSON 字段优先用 json 标签，否则保留 Go 大小写。嵌入字段展开到外层。一般返回 {code, msg, data}，本文列的是 data 类型。未识别的返回省略，不能据此推断为空。GET 和 multipart/form-data 仅供参考，post 命令只发 JSON。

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

## 服务 `auto`（6 个命令）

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
	MediaMarks []mods.MediaMark
}
```

### `getWholeReport`

来源：`backend/services/auto/msg.go`

```go
type GetWholeReportReq struct {
}
type GetWholeReportRet struct {
	Suc        bool
	Report     mods.WholeReport
	MediaMarks []mods.MediaMark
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
	Suc        bool
	Report     mods.DayReport
	MediaMarks []mods.MediaMark
}
```

### `setMediaMarks`

来源：`backend/services/auto/msg.go`

```go
type SetMediaMarksReq struct {
	Marks []mods.MediaMark
}
type SetMediaMarksRet struct {
	Suc   bool
	Marks []mods.MediaMark
}
```

### `DayReport`

```go
type DayReport struct {
	Weather      spider.WeatherReturn
	WeatherIndex spider.IndexReturn
	Summary      string     `json:",omitempty"`
	Digest       *DayDigest `json:"digest,omitempty"`
	BbcNews      []spider.BBCRssItem
	NytNews      []spider.NYTimesRssItem
	KeywordNews []KeywordNewsGroup
	GoogleNews []struct {
		KeyWord string
		News    []spider.GoogleRssItem
	} `json:",omitempty"`
}
```

### `MediaMark`

```go
type MediaMark struct {
	Match string `json:"match"`
	Label string `json:"label"` // 枪媒：收钱写黑稿、软文；谣媒：内宣媒体
}
```

### `WholeReport`

```go
type WholeReport struct {
	BbcNews    []spider.BBCRssItem
	NytNews    []spider.NYTimesRssItem
	GoogleNews []struct {
		KeyWord string
		News    []spider.GoogleRssItem
	}
}
```

### `DayDigest`

```go
type DayDigest struct {
	PushBrief     DailyPushBrief   `json:"pushBrief"`
	Overview      string           `json:"overview"`
	ImportantNews []DigestItem     `json:"importantNews"`
	KeywordBriefs []KeywordBrief   `json:"keywordBriefs"`
	TopicBriefs   []TopicBrief     `json:"topicBriefs"`
	Coverage      []DigestCoverage `json:"coverage"`
}
```

### `KeywordNewsGroup`

```go
type KeywordNewsGroup struct {
	Keyword string `json:"keyword"`
	Summary string            `json:"summary"`
	News    []KeywordNewsItem `json:"news"`
	Error string `json:"error,omitempty"`
}
```

### `DailyPushBrief`

```go
type DailyPushBrief struct {
	WeatherLine string `json:"weatherLine"`
	Outfit   string `json:"outfit"`
	Overview string `json:"overview"`
	ImportantNews []DigestItem   `json:"importantNews"`
	KeywordBriefs []KeywordBrief `json:"keywordBriefs"`
}
```

### `DigestItem`

```go
type DigestItem struct {
	Title      string   `json:"title"`
	Summary    string   `json:"summary"`
	Topic      string   `json:"topic"`
	Importance int      `json:"importance"`
	SourceRefs []string `json:"sourceRefs"`
}
```

### `KeywordBrief`

```go
type KeywordBrief struct {
	Keyword    string   `json:"keyword"`
	Summary    string   `json:"summary"`
	Count      int      `json:"count"`
	SourceRefs []string `json:"sourceRefs"`
}
```

### `TopicBrief`

```go
type TopicBrief struct {
	Topic      string   `json:"topic"`
	Summary    string   `json:"summary"`
	SourceRefs []string `json:"sourceRefs"`
}
```

### `DigestCoverage`

```go
type DigestCoverage struct {
	Ref        string `json:"ref"`
	Topic      string `json:"topic"`
	InPush     bool   `json:"inPush"`
	Importance int    `json:"importance"`
}
```

### `KeywordNewsItem`

```go
type KeywordNewsItem struct {
	Title     string `json:"title"`
	URL       string `json:"url"`
	Source    string `json:"source"`
	Published string `json:"published"` // YYYY-MM-DD；拿不准时为空
	Summary   string `json:"summary"`
	Kind string `json:"kind,omitempty"`
	Caution string `json:"caution,omitempty"`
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
type GetToolReq struct {
}
type GetToolRet struct {
	ID2ToolData map[string]tool.ToolData
}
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

### `ToolData`

```go
type ToolData struct {
	Name      string
	Typ       ToolType
	Created   time.Time
	Updated   time.Time
	githubUrl url.URL
	Addr      string
}
```

### `WebEnvData`

```go
type WebEnvData struct {
	EnvID         uint32
	Param         []string
	DefaultToolID string
	Note          string
}
```

### `EnvData`

```go
type EnvData struct {
	Param         []string
	DefaultToolID string
	Note          string
}
```

### `TaskIO`

```go
type TaskIO struct {
	From    string
	Content string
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
type ChangeLibraryScoreDetailRet struct {
	Detail protocol.PLibraryScoreDetail
}
```

### `getOverview`

来源：`backend/services/todone/msg_overview.go`

```go
type GetOverviewReq struct {
	UserID string
	DoneSince string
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

### `PDirTree`

```go
type PDirTree struct {
	RootDir     PDir
	ChildrenDir []PDirTree
	ChildrenGrp []PGroup
}
```

### `PSubGroup`

```go
type PSubGroup struct {
	ID    uint32
	Title string
	Note  string
	Index float32
}
```

### `PTask`

```go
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
```

### `LibraryTaskScope`

```go
type LibraryTaskScope struct {
	DirID      uint32
	GroupID    uint32
	SubGroupID uint32
	TaskID     uint32
}
```

### `PLibraryNote`

```go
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
```

### `PLibraryScoreDetail`

```go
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
```

### `LibraryScoreDetailInput`

```go
type LibraryScoreDetailInput struct {
	Mode          string
	Comment       string
	ObjScore      *LibraryScoreDimensionInput
	SubScore      *LibraryScoreDimensionInput
	InnovateScore *LibraryScoreDimensionInput
}
```

### `OverviewGroup`

```go
type OverviewGroup struct {
	DirID    uint32
	GroupID  uint32
	Type     int
	Title    string
	Path     []string
}
```

### `OverviewSubGroup`

```go
type OverviewSubGroup struct {
	ID      uint32
	GroupID uint32
	Title   string
	Index   float32
}
```

### `OverviewTask`

```go
type OverviewTask struct {
	GroupID     uint32
	SubGroupID  uint32
	ParentTitle string
	Task        protocol.PTask // 不含 Note
}
```

### `OverviewRoutineNode`

```go
type OverviewRoutineNode struct {
	GroupID uint32
	Node    protocol.PRoutineNode
}
```

### `OverviewFavorite`

```go
type OverviewFavorite struct {
	GroupID    uint32
	SubGroupID uint32
}
```

### `PRoutineNode`

```go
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
```

### `RoutineDelTasks`

```go
type RoutineDelTasks struct {
	SubGroupID uint32
	TaskIDs    []uint32
}
```

### `PDir`

```go
type PDir struct {
	ID    uint32
	Title string
	Note  string
	Index float32
}
```

### `PGroup`

```go
type PGroup struct {
	ID    uint32
	Title string
	Note  string
	Index float32
	Type  int
}
```

### `PLibraryScoreDimension`

```go
type PLibraryScoreDimension struct {
	Value      uint8
	Adjustment int8
	Comment    string
}
```

### `LibraryScoreDimensionInput`

```go
type LibraryScoreDimensionInput struct {
	Value      uint8
	Adjustment int8
	Comment    string
}
```

## HTTP 路由（平台自带接口）

调用：`plat.py post <路径> '<json>'`。`/admin/*` 需要 admin 权限；`/misc/api-token/*` 令牌调不了。

- `POST /login` → `login`（`backend/platform/admin_api.go:22`）
  - 请求：`` struct { Username string `json:"username"` Password string `json:"password"` } ``
- `POST /logout` → `logout`（`backend/platform/admin_api.go:124`）
- `POST /check` → `check`（`backend/platform/admin_api.go:156`）
  - 返回 data：`{User, Permission, ValidTime}`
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
  - 请求：`` struct { Conditions map[string]any `json:"conditions"` PageNum int `json:"pageNum"` PageSize int `json:"pageSize"` OrderBy string `json:"orderBy"` Desc bool `json:"desc"` } ``
  - 返回 data：`{List, Total}`
- `POST /misc/api-token/list` → `apiTokenList`（`backend/platform/api_token.go:282`）
- `POST /misc/api-token/create` → `apiTokenCreate`（`backend/platform/api_token.go:310`）
  - 请求：`` struct { Name string Permissions []string ExpireDays int } ``
- `POST /misc/api-token/update` → `apiTokenUpdate`（`backend/platform/api_token.go:369`）
  - 请求：`` struct { ID string Name string Permissions []string } ``
- `POST /misc/api-token/delete` → `apiTokenDelete`（`backend/platform/api_token.go:406`）
  - 请求：`` struct { ID string } ``
  - 返回 data：`null`
- `GET /share-link/:username/:token` → `shareLinkDownload`（`backend/platform/subscription.go:1117`）
- `POST /service/:name/:cmd` → `serviceHandle`（`backend/platform/svr_api.go:19`）
- `POST /debug/:name/:cmd` → `serviceDebugHandle`（`backend/platform/svr_api.go:78`）
- `POST /cfg/plat/set` → `cfgPlatSet`（`backend/platform/svr_api.go:116`）
  - 请求：`` struct { Key string `json:"key"` Val string `json:"val"` } ``
  - 返回 data：`null`
- `POST /cfg/:svr/set` → `cfgServiceSet`（`backend/platform/svr_api.go:150`）
  - 请求：`` struct { Key string `json:"key"` Val string `json:"val"` } ``
  - 返回 data：`null`
- `POST /cfg/:svr/:user/set` → `cfgServiceUserSet`（`backend/platform/svr_api.go:190`）
  - 请求：`` struct { Key string `json:"key"` Val string `json:"val"` } ``
  - 返回 data：`null`
- `POST /cfg/plat/get` → `cfgPlatGet`（`backend/platform/svr_api.go:213`）
- `POST /cfg/:svr/get` → `cfgServiceGet`（`backend/platform/svr_api.go:227`）
- `POST /cfg/:svr/:user/get` → `cfgServiceUserGet`（`backend/platform/svr_api.go:246`）
- `POST /misc/ai/run` → `aiRun`（`backend/platform/ai_gateway.go:12`）
  - 请求：`` type aiRunReq struct { Action aiAction `json:"action"` Payload json.RawMessage `json:"payload"` } ``
  - library.reviewNotesDigest：`libraryReviewNoteDigestPayload` → `libraryReviewDigestResp`
- `POST /misc/ai/transcribe` → `aiTranscribe`（`backend/platform/ai_transcribe.go:34`）
  - 请求：`` multipart/form-data file, language, prompt ``
  - 返回 data：`aiTranscribeResp`
- `POST /misc/ai/transcribe/capability` → `aiTranscribeCapability`（`backend/platform/ai_transcribe_realtime.go:175`）
  - 返回 data：`aiTranscribeCapabilityResp`
- `GET /misc/ai/transcribe/realtime` → `aiTranscribeRealtime`（`backend/platform/ai_transcribe_realtime.go:84`）
- `POST /misc/ai/transcribe/bench` → `aiTranscribeBench`（`backend/platform/ai_transcribe_bench.go:81`）
  - 请求：`` multipart/form-data file, protocol, model ``
  - 返回 data：`aiTranscribeBenchResp`
- `POST /misc/ai/config/get` → `aiConfigGet`（`backend/platform/ai_config.go:31`）
  - 返回 data：`AIPlatformConfig`
- `POST /misc/ai/config/set` → `aiConfigSet`（`backend/platform/ai_config.go:44`）
  - 请求：`` AIPlatformConfig ``
  - 返回 data：`null`
- `POST /misc/ai/config/queue/test` → `aiQueueTest`（`backend/platform/ai_config.go:85`）
  - 请求：`` multipart/form-data config, queueID, input, file, language, prompt ``
  - 返回 data：`aiQueueTestResp`
- `POST /misc/ai/config/provider/models` → `aiProviderModels`（`backend/platform/ai_config.go:63`）
  - 请求：`` struct { Provider share.AIProviderConfig `json:"provider"` } ``
  - 返回 data：`[]AIDiscoveredModel`
- `POST /misc/gpt-rewrite` → `gptRewrite`（`backend/platform/svr_api.go:258`）
  - 请求：`` struct { Content string `json:"content"` } ``
- `POST /misc/r2-presigned-url` → `getR2PresignedURL`（`backend/platform/svr_api.go:339`）
  - 请求：`` struct { FileName string `json:"fileName"` FileType string `json:"fileType"` } ``
  - 返回 data：`{UploadURL, PublicURL}`
- `POST /misc/subscription/list` → `subscriptionList`（`backend/platform/subscription.go:1009`）
  - 返回 data：`subscriptionListResp`
- `POST /misc/subscription/create` → `subscriptionCreate`（`backend/platform/subscription.go:1023`）
  - 请求：`` type subscriptionCreateReq struct { Name string `json:"name"` UpstreamURL string `json:"upstreamUrl"` WorkerForwardURL string `json:"workerForwardUrl"` WorkerForwardEnabled bool `json:"workerForwardEnabled"` MonitorEnabled bool `json:"monitorEnabled"` CacheEnabled bool `json:"cacheEnabled"` } ``
  - 返回 data：`subscriptionMutationResp`
- `POST /misc/subscription/update` → `subscriptionUpdate`（`backend/platform/subscription.go:1042`）
  - 请求：`` type subscriptionUpdateReq struct { ID string `json:"id"` Name string `json:"name"` UpstreamURL string `json:"upstreamUrl"` WorkerForwardURL string `json:"workerForwardUrl"` WorkerForwardEnabled bool `json:"workerForwardEnabled"` MonitorEnabled bool `json:"monitorEnabled"` CacheEnabled bool `json:"cacheEnabled"` } ``
  - 返回 data：`subscriptionMutationResp`
- `POST /misc/subscription/delete` → `subscriptionDelete`（`backend/platform/subscription.go:1061`）
  - 请求：`` type subscriptionDeleteReq struct { ID string `json:"id"` } ``
  - 返回 data：`subscriptionDeleteResp`
- `POST /misc/subscription/rotate` → `subscriptionRotate`（`backend/platform/subscription.go:1079`）
  - 请求：`` type subscriptionRotateReq struct { ID string `json:"id"` } ``
  - 返回 data：`subscriptionMutationResp`
- `POST /misc/subscription/check` → `subscriptionCheck`（`backend/platform/subscription.go:1098`）
  - 请求：`` type subscriptionCheckReq struct { ID string `json:"id"` } ``
  - 返回 data：`subscriptionMutationResp`
- `POST /misc/home/get` → `homeLayoutGet`（`backend/platform/home_layout.go:51`）
  - 返回 data：`homeLayoutRecord`
- `POST /misc/home/set` → `homeLayoutSet`（`backend/platform/home_layout.go:67`）
  - 请求：`` type homeLayoutSetReq struct { Version int Layout json.RawMessage } ``
  - 返回 data：`homeLayoutRecord`
- `POST /misc/money/book/list` → `moneyBookList`（`backend/platform/money_book_api.go:136`）
  - 返回 data：`moneyBookListResp`
- `POST /misc/money/book/create` → `moneyBookCreate`（`backend/platform/money_book_api.go:150`）
  - 请求：`` type moneyBookCreateReq struct { Name string `json:"name"` } ``
  - 返回 data：`moneyBookMutationResp`
- `POST /misc/money/book/update` → `moneyBookUpdate`（`backend/platform/money_book_api.go:168`）
  - 请求：`` type moneyBookUpdateReq struct { ID string `json:"id"` Name string `json:"name"` PrimaryBalanceAccountID string `json:"primaryBalanceAccountId"` Enabled bool `json:"enabled"` ViewerUsers []string `json:"viewerUsers"` } ``
  - 返回 data：`moneyBookMutationResp`
- `POST /misc/money/book/delete` → `moneyBookDelete`（`backend/platform/money_book_api.go:185`）
  - 请求：`` type moneyBookDeleteReq struct { ID string `json:"id"` } ``
  - 返回 data：`{"suc": true}`
- `POST /misc/money/book/export-json` → `moneyBookExportJSON`（`backend/platform/money_book_api.go:201`）
  - 请求：`` type moneyBookExportReq struct { BookID string `json:"bookId"` } ``
  - 返回 data：`moneyBookExportResp`
- `POST /misc/money/book/import-json` → `moneyBookImportJSON`（`backend/platform/money_book_api.go:218`）
  - 请求：`` type moneyBookImportReq struct { Archive moneyBookArchive `json:"archive"` } ``
  - 返回 data：`moneyBookMutationResp`
- `POST /misc/money/book/grant-dashboard` → `moneyBookGrantDashboard`（`backend/platform/money_book_api.go:236`）
  - 请求：`` type moneyBookGrantDashboardReq struct { BookID string `json:"bookId"` ViewerUsers []string `json:"viewerUsers"` } ``
  - 返回 data：`moneyBookMutationResp`
- `POST /misc/money/item/list` → `moneyItemList`（`backend/platform/money_book_api.go:253`）
  - 请求：`` type moneyItemListReq struct { BookID string `json:"bookId"` } ``
  - 返回 data：`moneyItemListResp`
- `POST /misc/money/item/update` → `moneyItemUpdate`（`backend/platform/money_book_api.go:270`）
  - 请求：`` type moneyItemUpdateReq struct { BookID string `json:"bookId"` Items []MoneyItem `json:"items"` } ``
  - 返回 data：`moneyItemListResp`
- `POST /misc/money/record/create` → `moneyRecordCreate`（`backend/platform/money_book_api.go:287`）
  - 请求：`` type moneyRecordCreateReq struct { BookID string `json:"bookId"` Date string `json:"date"` CopyFromRecordID string `json:"copyFromRecordId"` } ``
  - 返回 data：`moneyRecordResp`
- `POST /misc/money/record/get` → `moneyRecordGet`（`backend/platform/money_book_api.go:305`）
  - 请求：`` type moneyRecordReq struct { BookID string `json:"bookId"` RecordID string `json:"recordId"` } ``
  - 返回 data：`moneyRecordResp`
- `POST /misc/money/record/update` → `moneyRecordUpdate`（`backend/platform/money_book_api.go:322`）
  - 请求：`` type moneyRecordUpdateReq struct { BookID string `json:"bookId"` Record ReconciliationRecord `json:"record"` } ``
  - 返回 data：`moneyRecordResp`
- `POST /misc/money/record/delete` → `moneyRecordDelete`（`backend/platform/money_book_api.go:339`）
  - 请求：`` type moneyRecordReq struct { BookID string `json:"bookId"` RecordID string `json:"recordId"` } ``
  - 返回 data：`{"suc": true}`
- `POST /misc/money/record/compute` → `moneyRecordCompute`（`backend/platform/money_book_api.go:355`）
  - 请求：`` type moneyRecordReq struct { BookID string `json:"bookId"` RecordID string `json:"recordId"` } ``
  - 返回 data：`moneyRecordResp`
- `POST /misc/money/record/confirm` → `moneyRecordConfirm`（`backend/platform/money_book_api.go:372`）
  - 请求：`` type moneyRecordReq struct { BookID string `json:"bookId"` RecordID string `json:"recordId"` } ``
  - 返回 data：`moneyRecordResp`
- `POST /misc/money/record/list` → `moneyRecordList`（`backend/platform/money_book_api.go:390`）
  - 请求：`` type moneyRecordListReq struct { BookID string `json:"bookId"` } ``
  - 返回 data：`moneyRecordListResp`
- `POST /misc/money/dashboard/get` → `moneyDashboardGet`（`backend/platform/money_book_api.go:407`）
  - 请求：`` type moneyDashboardReq struct { BookID string `json:"bookId"` } ``
  - 返回 data：`moneyDashboardResp`
- `POST /misc/money/import/excel/preview` → `moneyImportExcelPreview`（`backend/platform/money_book_api.go:426`）
  - 请求：`` type moneyImportExcelPreviewReq struct { BookID string `json:"bookId"` FileName string `json:"fileName"` FileBase64 string `json:"fileBase64"` } ``
  - 返回 data：`moneyImportExcelPreviewResp`
- `POST /misc/money/import/excel/confirm` → `moneyImportExcelConfirm`（`backend/platform/money_book_api.go:443`）
  - 请求：`` type moneyImportExcelConfirmReq struct { BookID string `json:"bookId"` PreviewID string `json:"previewId"` } ``
  - 返回 data：`moneyImportConfirmResp`

## HTTP 请求与响应类型

### `libraryReviewNoteDigestPayload`

```go
type libraryReviewNoteDigestPayload struct {
	Title     string                    `json:"title"`
	Category  string                    `json:"category"`
	Author    string                    `json:"author"`
	RoundName string                    `json:"roundName"`
	Notes     []libraryReviewDigestNote `json:"notes"`
}
```

### `libraryReviewDigestResp`

```go
type libraryReviewDigestResp struct {
	Positives []libraryReviewDigestPoint `json:"positives"`
	Negatives []libraryReviewDigestPoint `json:"negatives"`
	Records   []libraryReviewDigestPoint `json:"records"`
}
```

### `aiTranscribeResp`

```go
type aiTranscribeResp struct {
	Text     string  `json:"text"`
	Language string  `json:"language,omitempty"`
	Duration float64 `json:"duration,omitempty"`
}
```

### `aiTranscribeCapabilityResp`

```go
type aiTranscribeCapabilityResp struct {
	Mode       string `json:"mode"`
	SampleRate int    `json:"sampleRate,omitempty"`
}
```

### `aiTranscribeBenchResp`

```go
type aiTranscribeBenchResp struct {
	Text       string `json:"text"`
	DurationMS int64  `json:"durationMS"`
}
```

### `AIPlatformConfig`

```go
type AIPlatformConfig struct {
	Version    int                `json:"version"`
	Providers  []AIProviderConfig `json:"providers"`
	Queues     []AIModelQueue     `json:"queues"`
	Businesses []AIBusinessConfig `json:"businesses"`
}
```

### `aiQueueTestResp`

```go
type aiQueueTestResp struct {
	Type       aiv2.ModelType `json:"type"`
	OutputText string         `json:"outputText,omitempty"`
	Language   string         `json:"language,omitempty"`
	Duration   float64        `json:"duration,omitempty"`
	share.AIQueueRunMeta
}
```

### `AIDiscoveredModel`

```go
type AIDiscoveredModel struct {
	Name      string                  `json:"name"`
	Type      ai.ModelType            `json:"type"`
	Reasoning []ai.ReasoningEffort    `json:"reasoning"`
	Tools     []ai.ChatTool           `json:"tools"`
	Source    AIModelCapabilitySource `json:"source"`
}
```

### `subscriptionListResp`

```go
type subscriptionListResp struct {
	Items []subscriptionListItem `json:"items"`
}
```

### `subscriptionMutationResp`

```go
type subscriptionMutationResp struct {
	Item subscriptionListItem `json:"item"`
}
```

### `subscriptionDeleteResp`

```go
type subscriptionDeleteResp struct {
	Suc bool `json:"suc"`
}
```

### `homeLayoutRecord`

```go
type homeLayoutRecord struct {
	Version   int
	UpdatedAt int64 // unix ms
	Layout    json.RawMessage
}
```

### `moneyBookListResp`

```go
type moneyBookListResp struct {
	Books []MoneyBook `json:"books"`
}
```

### `moneyBookMutationResp`

```go
type moneyBookMutationResp struct {
	Book MoneyBook `json:"book"`
}
```

### `moneyBookExportResp`

```go
type moneyBookExportResp struct {
	Archive moneyBookArchive `json:"archive"`
}
```

### `moneyBookArchive`

```go
type moneyBookArchive struct {
	SchemaVersion int                    `json:"schemaVersion"`
	ExportedAt    time.Time              `json:"exportedAt"`
	Book          MoneyBook              `json:"book"`
	Items         []MoneyItem            `json:"items"`
	Records       []ReconciliationRecord `json:"records"`
}
```

### `moneyItemListResp`

```go
type moneyItemListResp struct {
	Items []MoneyItem `json:"items"`
}
```

### `MoneyItem`

```go
type MoneyItem struct {
	ID                        string `json:"id"`
	BookID                    string `json:"bookId"`
	Name                      string `json:"name"`
	Type                      string `json:"type"`
	Enabled                   bool   `json:"enabled"`
	Sort                      int    `json:"sort"`
	IncludeInReconcile        bool   `json:"includeInReconcile"`
	IncludeInCash             bool   `json:"includeInCash"`
	IncludeInInvestmentProfit bool   `json:"includeInInvestmentProfit"`
	IncludeInNetAsset         bool   `json:"includeInNetAsset"`
	IncludeInLiability        bool   `json:"includeInLiability"`
	Note                      string `json:"note"`
}
```

### `moneyRecordResp`

```go
type moneyRecordResp struct {
	Record ReconciliationRecordView `json:"record"`
}
```

### `ReconciliationRecord`

```go
type ReconciliationRecord struct {
	SchemaVersion int                   `json:"schemaVersion"`
	ID            string                `json:"id"`
	BookID        string                `json:"bookId"`
	Date          string                `json:"date"`
	Status        string                `json:"status"`
	Entries       []ReconciliationEntry `json:"entries"`
	Events        []MoneyEvent          `json:"events"`
	Source        string                `json:"source"`
	SourceRef     string                `json:"sourceRef"`
	CreatedBy     string                `json:"createdBy"`
	ConfirmedBy   string                `json:"confirmedBy"`
	CreatedAt     time.Time             `json:"createdAt"`
	UpdatedAt     time.Time             `json:"updatedAt"`
	ConfirmedAt   time.Time             `json:"confirmedAt"`
}
```

### `moneyRecordListResp`

```go
type moneyRecordListResp struct {
	Items []moneyRecordListItem `json:"items"`
}
```

### `moneyDashboardResp`

```go
type moneyDashboardResp struct {
	Book           MoneyBook                  `json:"book"`
	Items          []MoneyItem                `json:"items"`
	LatestRecordID string                     `json:"latestRecordId"`
	LatestDate     string                     `json:"latestDate"`
	Records        []ReconciliationRecordView `json:"records"`
	Events         []MoneyEvent               `json:"events"`
}
```

### `moneyImportExcelPreviewResp`

```go
type moneyImportExcelPreviewResp struct {
	Preview moneyImportPreview `json:"preview"`
}
```

### `moneyImportConfirmResp`

```go
type moneyImportConfirmResp struct {
	Created       []moneyRecordIndexItem `json:"created"`
	SkippedSheets []string               `json:"skippedSheets"`
}
```

### `libraryReviewDigestNote`

```go
type libraryReviewDigestNote struct {
	Time    string `json:"time"`
	Content string `json:"content"`
}
```

### `libraryReviewDigestPoint`

```go
type libraryReviewDigestPoint struct {
	Point    string `json:"point"`
	Evidence string `json:"evidence,omitempty"`
}
```

### `AIProviderConfig`

```go
type AIProviderConfig struct {
	ID       string             `json:"id"`
	Name     string             `json:"name"`
	Protocol AIProviderProtocol `json:"protocol"`
	BaseURL  string             `json:"baseURL"`
	ProxyURL string           `json:"proxyURL,omitempty"`
	Token    string           `json:"token"`
	Models   []ai.ModelConfig `json:"models"`
}
```

### `AIModelQueue`

```go
type AIModelQueue struct {
	ID    string             `json:"id"`
	Name  string             `json:"name"`
	Type  ai.ModelType       `json:"type"`
	Items []AIModelQueueItem `json:"items"`
}
```

### `AIBusinessConfig`

```go
type AIBusinessConfig struct {
	Scene   AIScene      `json:"scene"`
	Type    ai.ModelType `json:"type"`
	QueueID string       `json:"queueID"`
}
```

### `AIQueueRunMeta`

```go
type AIQueueRunMeta struct {
	ProviderID string           `json:"providerID,omitempty"`
	ModelID    ai.ModelID       `json:"modelID,omitempty"`
	Attempts   []AIQueueAttempt `json:"attempts"`
	Error      string           `json:"error,omitempty"`
}
```

### `subscriptionListItem`

```go
type subscriptionListItem struct {
	ID               string  `json:"id"`
	Name             string  `json:"name"`
	UpstreamURL      string  `json:"upstreamUrl"`
	WorkerForwardURL string  `json:"workerForwardUrl"`
	WorkerEnabled    bool    `json:"workerForwardEnabled"`
	MonitorEnabled   bool    `json:"monitorEnabled"`
	CacheEnabled     bool    `json:"cacheEnabled"`
	CacheAvailable   bool    `json:"cacheAvailable"`
	CachedAt         string  `json:"cachedAt"`
	ShareURL         string  `json:"shareUrl"`
	LastCheckAt      string  `json:"lastCheckAt"`
	LastCheckStatus  string  `json:"lastCheckStatus"`
	LastError        string  `json:"lastError"`
	TrafficSummary   string  `json:"trafficSummary"`
	UsagePercent     float64 `json:"usagePercent"`
	ExpireAt         string  `json:"expireAt"`
	ExpireRemainDays int     `json:"expireRemainDays"`
}
```

### `MoneyBook`

```go
type MoneyBook struct {
	SchemaVersion           int       `json:"schemaVersion"`
	ID                      string    `json:"id"`
	Name                    string    `json:"name"`
	PrimaryBalanceAccountID string    `json:"primaryBalanceAccountId"`
	Enabled                 bool      `json:"enabled"`
	Deleted                 bool      `json:"deleted"`
	ViewerUsers             []string  `json:"viewerUsers"`
	CreatedAt               time.Time `json:"createdAt"`
	UpdatedAt               time.Time `json:"updatedAt"`
}
```

### `ReconciliationRecordView`

```go
type ReconciliationRecordView struct {
	ReconciliationRecord
	IntervalDays int `json:"intervalDays"`
}
```

### `ReconciliationEntry`

```go
type ReconciliationEntry struct {
	ItemID                         string  `json:"itemId"`
	ItemNameSnapshot               string  `json:"itemNameSnapshot"`
	ItemTypeSnapshot               string  `json:"itemTypeSnapshot"`
	IncludeInReconcileSnapshot     bool    `json:"includeInReconcileSnapshot"`
	IncludeInLiabilitySnapshot     bool    `json:"includeInLiabilitySnapshot"`
	PreviousValueCents             int64   `json:"previousValueCents"`
	CurrentValueCents              int64   `json:"currentValueCents"`
	BookValueCents                 int64   `json:"bookValueCents"`
	ActualValueCents               int64   `json:"actualValueCents"`
	ChangeCents                    int64   `json:"changeCents"`
	AnnualizedRate                 float64 `json:"annualizedRate"`
	InvestmentPrincipalChangeCents int64   `json:"investmentPrincipalChangeCents"`
	Note                           string  `json:"note"`
}
```

### `MoneyEvent`

```go
type MoneyEvent struct {
	ID      string `json:"id"`
	Date    string `json:"date"`
	Content string `json:"content"`
}
```

### `moneyRecordListItem`

```go
type moneyRecordListItem struct {
	ID          string    `json:"id"`
	BookID      string    `json:"bookId"`
	Date        string    `json:"date"`
	Status      string    `json:"status"`
	CreatedBy   string    `json:"createdBy"`
	ConfirmedBy string    `json:"confirmedBy"`
	CreatedAt   time.Time `json:"createdAt"`
	ConfirmedAt time.Time `json:"confirmedAt"`
	Source      string    `json:"source"`
	SourceRef   string    `json:"sourceRef"`
}
```

### `moneyImportPreview`

```go
type moneyImportPreview struct {
	ID        string                    `json:"id"`
	BookID    string                    `json:"bookId"`
	FileName  string                    `json:"fileName"`
	Sheets    []moneyImportPreviewSheet `json:"sheets"`
	Warnings  []string                  `json:"warnings"`
	CreatedAt time.Time                 `json:"createdAt"`
}
```

### `moneyRecordIndexItem`

```go
type moneyRecordIndexItem struct {
	ID          string    `json:"id"`
	BookID      string    `json:"bookId"`
	Date        string    `json:"date"`
	Status      string    `json:"status"`
	CreatedBy   string    `json:"createdBy"`
	ConfirmedBy string    `json:"confirmedBy"`
	CreatedAt   time.Time `json:"createdAt"`
	ConfirmedAt time.Time `json:"confirmedAt"`
	Source      string    `json:"source"`
	SourceRef   string    `json:"sourceRef"`
}
```

### `AIModelQueueItem`

```go
type AIModelQueueItem struct {
	ProviderID      string             `json:"providerID"`
	ModelID         ai.ModelID         `json:"modelID"`
	ReasoningEffort ai.ReasoningEffort `json:"reasoningEffort,omitempty"`
	Tools           []ai.ChatTool      `json:"tools,omitempty"`
}
```

### `AIQueueAttempt`

```go
type AIQueueAttempt struct {
	ProviderID string     `json:"providerID"`
	ModelID    ai.ModelID `json:"modelID"`
	Success    bool       `json:"success"`
	Error      string     `json:"error,omitempty"`
	DurationMS int64      `json:"durationMS"`
}
```

### `moneyImportPreviewSheet`

```go
type moneyImportPreviewSheet struct {
	SheetName string             `json:"sheetName"`
	Date      string             `json:"date"`
	Valid     bool               `json:"valid"`
	Warnings  []string           `json:"warnings"`
	Summary   moneyImportSummary `json:"summary"`
	Events    []MoneyEvent       `json:"events"`
	RowsRead  int                `json:"rowsRead"`
}
```

### `moneyImportSummary`

```go
type moneyImportSummary struct {
	CashCents                  int64    `json:"cashCents"`
	NetAssetCents              int64    `json:"netAssetCents"`
	LiabilityCents             int64    `json:"liabilityCents"`
	TotalAssetCents            int64    `json:"totalAssetCents"`
	NetAssetChangeCents        int64    `json:"netAssetChangeCents"`
	InvestmentProfitCents      int64    `json:"investmentProfitCents"`
	NetAssetLiabilityRate      float64  `json:"netAssetLiabilityRate"`
	AssetLiabilityRate         float64  `json:"assetLiabilityRate"`
	PositiveAssetCents         int64    `json:"positiveAssetCents"`
	CalculationWarningMessages []string `json:"calculationWarningMessages"`
}
```

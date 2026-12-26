export interface PDir {
    ID: number;
    Title: string;
    Note: string;
    Index: number;
}

export interface PGroup {
    ID: number;
    Title: string;
    Note: string;
    Index: number;
    Type?: number; // GroupType: 0=Normal, 1=Library, 2=Routine
}

export interface PDirTree {
    RootDir: PDir;
    ChildrenDir: PDirTree[];
    ChildrenGrp: PGroup[];

    // 以下是前端补充数据
    Delete: boolean;
}

export interface PSubGroup {
    ID: number;
    Title: string;
    Note: string;
    Index: number;
}

export interface PTask {
    ID: number;
    Title: string;
    Note: string;
    Index: number;
    Tags: string[] | null;
    Done: boolean;
    ParentID: number;

    // 额外信息
    TaskType: number
    Started: boolean // 是否开始
    // 开始时间
    BeginTime: string
    // 结束时间或者截止时间
    EndTime: string

    Wait4: string
}

export enum TaskType {
    TODO = 0,
    DOING = 1,
}

export interface TaskKey {
    DirID: number
    GroupID: number
    SubGroupID: number
    TaskID: number
}

export enum LibraryItemStatus {
    TODO = 0,
    DOING = 1,
    DONE = 2,
    WAIT = 3,
    GIVE_UP = 4,
    ARCHIVED = 5,
}

export enum LibraryLogType {
    changeStatus = 0, // 改变状态
    score = 1, // 评分
    note = 2, // 备注（仅作界面类型标识和枚举占位，实际备注存在 library_notes 表）
    timelineCutoff = 3, // 时间线截断（此前历史不进入总时间线）
    addToLibrary = 4, // 添加到库（独立事件）
}

// 复杂评分数据（与 jianxing 一致）
export interface LibraryScoreData {
    value: number       // 1-5分
    plus: boolean       // 加分
    sub: boolean        // 减分
    comment: string     // 评分说明
}

// Library 扩展数据，存储在 Task.Note 字段中（JSON 格式）
export interface LibraryExtra {
    pictureAddress: string          // 原始封面图地址
    pictureAddressDetail?: string   // 详情封面图地址（裁剪后）
    picturePreview?: string         // 预览封面图地址（照片墙/时间线）
    author: string                  // 作者/制作方
    year?: number                   // 作品年份
    remark?: string                 // 作品备注
    category: string                // 分类（动漫/电影/游戏/小说等）
    isFavorite?: boolean            // 是否收藏
    isSensitive?: boolean           // 默认浏览时隐藏，搜索和详情直达仍可见
    currentRound: number            // 当前周目索引
    rounds: LibraryRound[]          // 所有周目数据
    mainScoreID?: string            // 主评分稳定 UUID
    createdAt: string               // 创建时间
    updatedAt: string               // 更新时间
}

// 单个周目
export interface LibraryRound {
    id: string                      // 稳定周目 UUID；Library Note 通过它归属
    name: string                    // 周目名称（如：首周目、二周目、DLC1等）
    logs: LibraryLogEntry[]         // 该周目的日志
    startTime: string               // 开始时间
    endTime?: string                // 结束时间
}

export interface LibraryNote {
    ID: string
    TaskID: number
    RoundID: string
    EventTime: string
    Content: string
    Revision: number
    CreatedAt: string
    UpdatedAt: string
}

// 日志条目
export interface LibraryLogEntry {
    id?: string                     // score 日志稳定 UUID；其他核心日志暂不要求
    type: LibraryLogType
    time: string
    status?: LibraryItemStatus      // 状态变更时的新状态
    autoRoundStart?: boolean        // 是否为系统自动生成的周目开始日志
    score?: number                  // 评分（1-5）
    scorePlus?: boolean             // 评分加分
    scoreSub?: boolean              // 评分减分
    comment?: string                // 核心日志备注
}

export interface LibraryScoreDetailDimension {
    Value: number
    Adjustment: -1 | 0 | 1
    Comment: string
}

export interface LibraryScoreDetail {
    ID: string
    TaskID: number
    RoundID: string
    Mode: 'simple' | 'complex'
    Comment: string
    ObjScore?: LibraryScoreDetailDimension
    SubScore?: LibraryScoreDetailDimension
    InnovateScore?: LibraryScoreDetailDimension
    Revision: number
    CreatedAt: string
    UpdatedAt: string
}

// 从 Task 解析出的 Library 完整数据
export interface LibraryItemFull {
    taskId: number
    title: string
    extra: LibraryExtra
    index: number
    tags: string[] | null
}

// 时间线条目
export interface TimelineEntry {
    time: string
    itemTitle: string
    itemId: number
    pictureAddress: string
    pictureAddressDetail?: string
    picturePreview?: string
    roundName: string
    logType: LibraryLogType
    status?: LibraryItemStatus
    score?: number
    scorePlus?: boolean
    scoreSub?: boolean
    comment?: string
}

// 状态显示名称映射
export const LibraryStatusNames: Record<LibraryItemStatus, string> = {
    [LibraryItemStatus.TODO]: '等待',
    [LibraryItemStatus.DOING]: '进行中',
    [LibraryItemStatus.DONE]: '已完成',
    [LibraryItemStatus.WAIT]: '搁置',
    [LibraryItemStatus.GIVE_UP]: '放弃',
    [LibraryItemStatus.ARCHIVED]: '归档',
}

// 状态颜色映射
export const LibraryStatusColors: Record<LibraryItemStatus, string> = {
    [LibraryItemStatus.TODO]: '#d9d9d9',
    [LibraryItemStatus.DOING]: '#1890ff',
    [LibraryItemStatus.DONE]: '#52c41a',
    [LibraryItemStatus.WAIT]: '#faad14',
    [LibraryItemStatus.GIVE_UP]: '#ff4d4f',
    [LibraryItemStatus.ARCHIVED]: '#595959',
}

// GroupType 枚举
export enum GroupType {
    Normal = 0,
    Library = 1,
    Routine = 2,
}

// 例行清单节点挂载层级
export enum RoutineNodeKind {
    Group = 0,
    SubGroup = 1,
    Task = 2,
}

// 例行清单节点配置与当前状态（不保留历史）
export interface PRoutineNode {
    Kind: RoutineNodeKind
    NodeID: number
    SubGroupID: number // 仅 Task 节点需要
    Folder: boolean // 分组节点：只组织子项，自身不参与勾选
    Optional: boolean
    Temp: boolean
    Paused?: boolean // 停用：留着不删，但不参与勾选、进度和逾期（子项跟着停）
    Rule: string // 周期规则 JSON，空串表示继承上级
    Mark: string // 当前完成标记
    PrevMark: string // 上一次标记，用于撤销勾选
}

import {useCallback, useEffect, useMemo, useRef, useState} from "react";
import {Button, Dropdown, Empty, Input, message, Popover, Spin, theme, Tooltip} from "antd";
import {FlagFilled, MoreOutlined, PlusOutlined, ReloadOutlined, RightOutlined} from "@ant-design/icons";
import dayjs, {Dayjs} from "dayjs";
import {GroupType, PRoutineNode} from "./net/protocal";
import {
    GetOverviewRet,
    OverviewGroup,
    OverviewSubGroup,
    OverviewTask,
    sendGetOverview,
    sendSaveRoutine,
    sendSetGroupFavorite,
    sendSetTaskDone,
} from "./net/send_back";
import {aggregate, Model, nextDone, nodeKey, toggleLeaves, undoNodes, VNode, withOwnerSync} from "./routineModel";
import {shortDate, todayStr} from "./routineRule";
import {aheadToast, CheckValue, RoutineCheck} from "./RoutineParts";
import {LocateTarget} from "./locate";
import {
    Bucket,
    buildFocus,
    buildModels,
    favScopeOf,
    FocusItem,
    itemDone,
    NodesByGroup,
    overviewNodes,
    routineDataOf,
    SOON_DAYS,
    TaskItem,
    RoutineItem,
    Timing,
    taskTiming,
} from "./focusModel";
import {useAppActive} from "../shell/runtime";
import "./Routine.css";
import "./Overview.css";
import {reportSaveFailed, trackSave} from "./saveStatus";

/**
 * 关注页：只看收藏的清单（整个分组或其中一栏）。
 * - 上半部分从收藏里挑出带日期的事。主栏按逾期、今天、进行中分段；旁边按天列出接下来 7 天。
 *   没设日期的任务（常开着的、持续进行的）不进上半部分，只在下面的收藏卡片里。
 * - 下半部分是收藏磁贴：只是去清单的入口，带一句状态，不列事项。
 * - 上半部分每行最右边的箭头、行下面的来源文字都能跳到它在清单里的原位置。
 * 宽屏主栏和日程左右并排；窄屏单列往下排。
 * 数据一次请求拿全（getOverview），勾选先改界面再发请求，失败退回。
 */

const FLAG_TAG = "[system]flag";

// 主栏里的三段，按这个顺序排；“接下来”单独放在旁边的日程里
const BANDS: { key: Bucket, title: string }[] = [
    {key: 'overdue', title: '逾期'},
    {key: 'today', title: '今天'},
    {key: 'doing', title: '进行中'},
];

function groupPath(g: OverviewGroup): string {
    return [...(g.Path ?? []), g.Title].join(' / ');
}

/** 一个收藏项（一列）：整个分组，或者分组里的一个子分组。 */
interface FavItem {
    key: string
    group: OverviewGroup
    subGroup: OverviewSubGroup | null
}

/** 收藏入口里的一行。 */
interface FavCandidate {
    key: string
    group: OverviewGroup
    subGroup: OverviewSubGroup | null
    text: string // 用来搜索
}

// ---------------- 页面 ----------------

interface OverviewProps {
    userID: string
    onOpenGroup: (group: OverviewGroup, target?: LocateTarget) => void
}

export default function Overview(props: OverviewProps) {
    const {token} = theme.useToken();
    const {userID} = props;
    const [data, setData] = useState<GetOverviewRet | null>(null);
    const [loading, setLoading] = useState(false);
    const [today, setToday] = useState(todayStr());
    // 这次页面里勾过的项：做完了也先留在原处（划掉），方便手滑撤销，下次加载才消失
    const [touched, setTouched] = useState<Set<string>>(new Set());
    const [nodes, setNodes] = useState<NodesByGroup>({});
    const nodesRef = useRef(nodes);
    nodesRef.current = nodes;

    // ---------- 加载与自动刷新 ----------
    // 切回窗口、切回应用都会触发静默刷新，两种触发常常同时到（以前一次切回会并发 2~3 个加载）。
    // 规矩：同一时间只有一个加载；短时间内只刷一次；有勾选正在保存时先不刷，等保存完再补一次；
    // 加载途中又发生了写入，这次的结果就是旧的，丢掉重拉，免得把刚勾的状态盖回去。
    const loadSeq = useRef(0);        // 每次加载 +1，只认最后一次的结果
    const loadingRef = useRef(false);
    const lastLoadAt = useRef(0);
    const writeGen = useRef(0);       // 每次写入开始 +1
    const writing = useRef(0);        // 正在保存的写入数
    const refreshPending = useRef(false);

    const load = useCallback(async (quiet = false) => {
        if (!userID) return;
        const seq = ++loadSeq.current;
        const gen = writeGen.current;
        loadingRef.current = true;
        lastLoadAt.current = Date.now();
        if (!quiet) setLoading(true);
        const ret = await sendGetOverview({UserID: userID, DoneSince: dayjs().startOf('day').toISOString()});
        if (seq !== loadSeq.current) return; // 已经有更新的加载
        loadingRef.current = false;
        setLoading(false);
        if (!ret.ok) {
            if (!quiet) message.error('加载总视图失败');
            return;
        }
        if (gen !== writeGen.current || writing.current > 0) {
            // 加载途中有写入：结果可能不含这次勾选，等写完再拉
            refreshPending.current = true;
            if (writing.current === 0) load(true).then();
            return;
        }
        setData(ret.data);
        setNodes(overviewNodes(ret.data));
        setTouched(new Set());
    }, [userID]);

    useEffect(() => {
        load().then();
    }, [load]);

    // 切回页面（或从别的应用切回 Todone）时静默刷新；跨过零点时更新“今天”
    const refreshQuietly = useCallback(() => {
        setToday(todayStr());
        if (writing.current > 0) {
            refreshPending.current = true;
            return;
        }
        if (loadingRef.current || Date.now() - lastLoadAt.current < 2000) return;
        load(true).then();
    }, [load]);
    useAppActive(refreshQuietly);
    useEffect(() => {
        const timer = window.setInterval(() => setToday(todayStr()), 60 * 1000);
        window.addEventListener('focus', refreshQuietly);
        return () => {
            window.removeEventListener('focus', refreshQuietly);
            window.clearInterval(timer);
        };
    }, [refreshQuietly]);

    /** 包住一次写入：写入期间不刷新，写完补上被推迟的刷新。 */
    const guardWrite = async <T, >(p: () => Promise<T>): Promise<T> => {
        writeGen.current++;
        writing.current++;
        try {
            return await p();
        } finally {
            writing.current--;
            if (writing.current === 0 && refreshPending.current) {
                refreshPending.current = false;
                load(true).then();
            }
        }
    };

    const groups = useMemo(() => data?.Groups ?? [], [data]);
    const groupByID = useMemo(() => new Map(groups.map((g) => [g.GroupID, g])), [groups]);

    // 例行清单的原始数据（按清单分好），模型随 nodes / today 重算
    const routineData = useMemo(() => routineDataOf(data), [data]);
    const models = useMemo(() => buildModels(routineData, nodes, today), [routineData, nodes, today]);

    // ---------- 上半部分 ----------

    // 收藏范围：整个收藏的分组，和单独收藏的栏（子分组）
    const favScope = useMemo(() => favScopeOf(data), [data]);

    const focus = useMemo(() => buildFocus({data, routineData, models, favScope, touched, today}),
        [data, routineData, models, favScope, touched, today]);

    // ---------- 写入 ----------

    const setTaskDone = async (ot: OverviewTask, done: boolean) => {
        const g = groupByID.get(ot.GroupID);
        if (!g) return;
        const key = `t${ot.Task.ID}`;
        const patch = (value: boolean) => setData((prev) => prev && {
            ...prev,
            Tasks: (prev.Tasks ?? []).map((x) => x.Task.ID === ot.Task.ID ? {...x, Task: {...x.Task, Done: value}} : x),
        });
        setTouched((prev) => new Set(prev).add(key));
        patch(done);
        const ret = await guardWrite(() => trackSave(sendSetTaskDone({
            UserID: userID, DirID: g.DirID, GroupID: g.GroupID, SubGroupID: ot.SubGroupID, TaskID: ot.Task.ID, Done: done,
        })));
        if (!ret.ok) {
            reportSaveFailed([ot.Task.Title]);
            // 之后又点过就以新的为准，不撤回
            setData((prev) => prev && {
                ...prev,
                Tasks: (prev.Tasks ?? []).map((x) => x.Task.ID === ot.Task.ID && x.Task.Done === done ? {...x, Task: {...x.Task, Done: !done}} : x),
            });
        }
    };

    /**
     * 勾选例行事项。ahead 为真时（“接下来 7 天”里）只做提前完成 / 撤回提前，
     * 也不记“勾过”：提前完成的留在接下来里，不跑到上面的“今天”。
     */
    const toggleRoutine = async (gid: number, leaves: VNode[], touchKey?: string, ahead = false) => {
        const rd = routineData.get(gid);
        if (!rd) return;
        const ret = toggleLeaves(leaves, today, ahead);
        if (!ret.changed) {
            message.info(ret.waitingStart ? `${shortDate(ret.waitingStart)} 才开始` : '还没开始');
            return;
        }
        const before = nodesRef.current[gid] ?? {};
        const changed = withOwnerSync(gid, rd.subGroups, rd.tasks, before, ret.changed, today);
        if (!ahead) {
            if (touchKey) setTouched((prev) => new Set(prev).add(touchKey));
            // 节奏层勾完会从列表里消失：把这次涉及的节奏层都记为“勾过”，留在原处
            leaves.forEach((l) => setTouched((prev) => new Set(prev).add(`r${gid}:${l.owner.key}`)));
        }
        const ok = await writeRoutine(gid, changed, before, leaves.map((l) => l.task.Title));
        if (!ok || !ret.text) return;
        if (ret.mode !== 'ahead') {
            message.info(ret.text);
            return;
        }
        aheadToast(ret.text, () => writeRoutine(gid, undoNodes(changed, before), nodesRef.current[gid] ?? {}, leaves.map((l) => l.task.Title)).then());
    };

    /** 写入一个清单的节点，失败时只撤回这次改的、之后没再被改过的节点。 */
    const writeRoutine = async (gid: number, changed: PRoutineNode[], before: Record<string, PRoutineNode>, labels: string[]) => {
        const rd = routineData.get(gid);
        if (!rd) return false;
        setNodes((prev) => {
            const next = {...(prev[gid] ?? {})};
            changed.forEach((c) => {
                next[nodeKey(c.Kind, c.NodeID)] = c;
            });
            return {...prev, [gid]: next};
        });
        const res = await guardWrite(() => trackSave(sendSaveRoutine({UserID: userID, DirID: rd.group.DirID, GroupID: gid, Nodes: changed, DelTasks: []})));
        if (!res.ok) {
            reportSaveFailed(labels);
            // 只撤回这次改的、之后没再被改过的节点；整份退回会抹掉期间别的勾选
            setNodes((prev) => {
                const next = {...(prev[gid] ?? {})};
                changed.forEach((c) => {
                    const key = nodeKey(c.Kind, c.NodeID);
                    if (next[key] !== c) return;
                    if (before[key]) next[key] = before[key];
                    else delete next[key];
                });
                return {...prev, [gid]: next};
            });
        }
        return res.ok;
    };

    const setFavorite = async (g: OverviewGroup, subGroupID: number, favorite: boolean) => {
        const same = (f: { GroupID: number, SubGroupID: number }) => f.GroupID === g.GroupID && f.SubGroupID === subGroupID;
        const patch = (value: boolean) => setData((prev) => {
            if (!prev) return prev;
            const rest = (prev.Favorites ?? []).filter((f) => !same(f));
            return {...prev, Favorites: value ? [...rest, {GroupID: g.GroupID, SubGroupID: subGroupID}] : rest};
        });
        patch(favorite);
        const ret = await sendSetGroupFavorite({
            UserID: userID, ParentDirID: g.DirID, GroupID: g.GroupID, SubGroupID: subGroupID, Favorite: favorite,
        });
        if (!ret.ok) {
            message.error('操作失败');
            patch(!favorite);
            return;
        }
        // 后端只返回收藏范围内的任务，新收藏的要重新拉一次
        if (favorite) load(true).then();
    };

    // ---------- 渲染 ----------

    const rootStyle = {
        '--rt-primary': token.colorPrimary,
        '--rt-primary-bg': token.colorPrimaryBg,
        '--rt-warning': token.colorWarning,
        '--rt-warning-bg': token.colorWarningBg,
        '--rt-error': token.colorError,
        '--rt-error-bg': token.colorErrorBg,
        '--rt-text': token.colorText,
        '--rt-text-2': token.colorTextSecondary,
        '--rt-text-3': token.colorTextTertiary,
        '--rt-text-4': token.colorTextQuaternary,
        '--rt-border': token.colorBorderSecondary,
        '--rt-fill': token.colorFillQuaternary,
        '--rt-fill-2': token.colorFillTertiary,
        '--rt-card': token.colorBgContainer,
    } as React.CSSProperties;

    if (!data) {
        return <div className="ov-root" style={rootStyle}>
            <div className="ov-loading">{loading ? <Spin/> : <Button onClick={() => load()}>重新加载</Button>}</div>
        </div>;
    }

    const allSubGroups = [...(data.SubGroups ?? [])].sort((a, b) => a.Index - b.Index);
    const subGroupByID = new Map(allSubGroups.map((sg) => [sg.ID, sg]));
    const wholeFav = favScope.groups;
    const favSubIDs = favScope.subGroups;
    // 整个分组收藏了，它下面单独收藏的子分组就不再重复显示
    const favorites: FavItem[] = [];
    (data.Favorites ?? []).forEach((f) => {
        const g = groupByID.get(f.GroupID);
        if (!g) return;
        if (f.SubGroupID === 0) {
            favorites.push({key: `g${g.GroupID}`, group: g, subGroup: null});
            return;
        }
        const sg = subGroupByID.get(f.SubGroupID);
        if (sg && !wholeFav.has(g.GroupID)) favorites.push({key: `g${g.GroupID}:${sg.ID}`, group: g, subGroup: sg});
    });
    // 可收藏的：没收藏的分组，以及它下面没收藏的子分组（只有一个子分组时收子分组和收整个分组一样，不单列）
    const candidates: FavCandidate[] = [];
    groups.forEach((g) => {
        if (wholeFav.has(g.GroupID)) return;
        candidates.push({key: `g${g.GroupID}`, group: g, subGroup: null, text: groupPath(g)});
        const sgs = allSubGroups.filter((sg) => sg.GroupID === g.GroupID);
        if (sgs.length < 2) return;
        sgs.filter((sg) => !favSubIDs.has(sg.ID)).forEach((sg) => candidates.push({
            key: `g${g.GroupID}:${sg.ID}`, group: g, subGroup: sg, text: `${groupPath(g)} / ${sg.Title}`,
        }));
    });
    const live = (b: Bucket) => focus[b].filter((i) => !itemDone(i)).length;
    const counts = {overdue: live('overdue'), today: live('today'), doing: live('doing')};
    const mainEmpty = BANDS.every((b) => focus[b.key].length === 0);
    const t0 = dayjs(today);

    const jump = (it: FocusItem) => it.kind === 'task'
        ? props.onOpenGroup(it.group, {taskID: it.ot.Task.ID, subGroupID: it.ot.SubGroupID})
        : props.onOpenGroup(it.group, it.target);

    return <div className="ov-root" style={rootStyle}>
        <div className="ov-hero">
            <div className="ov-hero-main">
                <div className="ov-hero-date">{t0.format('M月D日')} 周{'日一二三四五六'[t0.day()]}</div>
                <div className="ov-hero-title">关注</div>
            </div>
            <div className="ov-stats">
                {counts.overdue > 0 && <span className="ov-stat ov-stat-error"><b>{counts.overdue}</b>逾期</span>}
                {counts.today > 0 && <span className="ov-stat ov-stat-warning"><b>{counts.today}</b>今天</span>}
                {counts.doing > 0 && <span className="ov-stat"><b>{counts.doing}</b>进行中</span>}
            </div>
            <Tooltip title="刷新">
                <Button type="text" icon={<ReloadOutlined spin={loading}/>} onClick={() => load()}/>
            </Tooltip>
        </div>

        <div className="ov-top">
            <section className="ov-panel ov-now">
                {mainEmpty && <div className="ov-calm">
                    {favorites.length === 0 ? '先在下面收藏要关注的清单' : '没有逾期和进行中的事'}
                </div>}
                {BANDS.filter((b) => focus[b.key].length > 0).map((b) => <div key={b.key} className={`ov-band ov-band-${b.key}`}>
                    <div className="ov-band-title">
                        {b.title}
                        {live(b.key) > 0 && <span className="ov-band-count">{live(b.key)}</span>}
                    </div>
                    {focus[b.key].map((it) => it.kind === 'task'
                        ? <TaskRow key={it.key} item={it} onDone={setTaskDone} onJump={() => jump(it)}/>
                        : <RoutineRow key={it.key} item={it} onJump={() => jump(it)}
                                      onToggle={(leaves) => toggleRoutine(it.group.GroupID, leaves, it.key)}/>)}
                </div>)}
            </section>
            <section className="ov-panel ov-agenda">
                <div className="ov-panel-title">接下来 {SOON_DAYS} 天</div>
                <Agenda items={focus.soon} today={t0} onJump={jump} onTaskDone={setTaskDone}
                        onAhead={(it) => toggleRoutine(it.group.GroupID, it.owner.ownLeaves, undefined, true)}/>
            </section>
        </div>

        <section className="ov-fav">
            <div className="ov-fav-title">
                收藏
                <FavPicker candidates={candidates} onPick={(c) => setFavorite(c.group, c.subGroup?.ID ?? 0, true)}/>
            </div>
            {favorites.length === 0
                ? <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="收藏清单或其中一栏，带日期的事会排到上面"/>
                : <div className="ov-tiles">
                    {favorites.map((f) => {
                        const g = f.group;
                        const status = g.Type === GroupType.Routine
                            ? routineStatus(models.get(g.GroupID), f.subGroup?.ID ?? 0)
                            : boardStatus((data.Tasks ?? []).filter((t) => t.GroupID === g.GroupID && (!f.subGroup || t.SubGroupID === f.subGroup.ID)), t0);
                        return <FavTile key={f.key}
                                        title={f.subGroup ? (f.subGroup.Title || g.Title) : g.Title}
                                        path={f.subGroup ? [...(g.Path ?? []), g.Title] : (g.Path ?? [])}
                                        status={status}
                                        onOpen={() => props.onOpenGroup(g, f.subGroup ? {subGroupID: f.subGroup.ID} : undefined)}
                                        onUnfavorite={() => setFavorite(g, f.subGroup?.ID ?? 0, false)}/>;
                    })}
                </div>}
        </section>
    </div>;
}

// ---------------- 上半部分 ----------------

function TimingTag(props: { timing: Timing }) {
    if (!props.timing.label) return null;
    return <span className={`ov-tag ov-tag-${props.timing.tone}`}>{props.timing.label}</span>;
}

/**
 * 上半部分每一行最右边的跳转按钮：一直显示（触屏也是），点了去清单里的原位置并闪一下。
 * 它在可勾选的标题带里，所以要拦住点击，不然会顺带勾掉这一行。胶囊不单独跳转。
 */
function RowJump(props: { onClick: () => void }) {
    return <span className="ov-row-jump" title="去清单里的原位置" onClick={(e) => {
        e.stopPropagation();
        props.onClick();
    }}><RightOutlined/></span>;
}

// 关注页上半部分的行：只有上面“圆圈 + 标题 + 右侧标签”这一条（ov-row-head）能点来勾选；
// 下面的来源文字只跳转，胶囊各勾各的，其余空白不响应（和例行清单页同一个规矩）。
function TaskRow(props: { item: TaskItem, onDone: (ot: OverviewTask, done: boolean) => void, onJump: () => void }) {
    const {ot, group, timing} = props.item;
    const t = ot.Task;
    const flagged = !!t.Tags?.includes(FLAG_TAG);
    return <div className={`ov-row ${t.Done ? 'ov-row-done' : ''}`}>
        <div className="ov-row-head" onClick={() => props.onDone(ot, !t.Done)}>
            <span className="ov-row-check">
                <RoutineCheck value={t.Done ? 'on' : 'off'} size={20}/>
            </span>
            <div className="ov-row-title">
                {flagged && <FlagFilled className="ov-flag"/>}
                {ot.ParentTitle && <span className="ov-row-parent">{ot.ParentTitle} ›</span>}
                {t.Title}
            </div>
            <TimingTag timing={timing}/>
            <RowJump onClick={props.onJump}/>
        </div>
        <div className="ov-row-below">
            <a className="ov-row-src" onClick={props.onJump}>{groupPath(group)}</a>
        </div>
    </div>;
}

/**
 * 例行清单的一个节奏层：一行标题带进度，下面把这一层的事项排成小胶囊，点一下勾一项。
 * 只有一个事项的层就是普通的一行。点标题这一条勾整层。
 */
function RoutineRow(props: { item: RoutineItem, onToggle: (leaves: VNode[]) => void, onJump: () => void }) {
    const {owner, timing, title, subTitle, group} = props.item;
    const leaves = owner.ownLeaves;
    const act = leaves.filter((l) => l.active);
    const done = act.filter((l) => l.checked).length;
    const multi = leaves.length > 1;
    const value = owner.complete ? 'on' : done > 0 ? 'mixed' : 'off';
    return <div className={`ov-row ${owner.complete ? 'ov-row-done' : ''}`}>
        <div className="ov-row-head" onClick={() => act.length > 0 && props.onToggle(leaves)}>
            <span className="ov-row-check">
                <RoutineCheck value={value} size={20} disabled={act.length === 0}/>
            </span>
            <div className="ov-row-title">
                {subTitle && <span className="ov-row-parent">{subTitle} ›</span>}
                {title}
                {multi && act.length > 0 && <span className="ov-progress">
                    <i style={{width: `${done / act.length * 100}%`}}/>
                </span>}
                {multi && <span className="ov-row-progress">{done}/{act.length}</span>}
            </div>
            <TimingTag timing={timing}/>
            <RowJump onClick={props.onJump}/>
        </div>
        <div className="ov-row-below">
            <a className="ov-row-src" onClick={props.onJump}>{groupPath(group)}</a>
            {multi && <div className="ov-chips">
                {act.map((l) => <span key={l.task.ID} title={l.task.Title}
                                      className={`ov-chip ${l.checked ? 'ov-chip-on' : ''}`}
                                      onClick={() => props.onToggle([l])}>
                    <RoutineCheck value={l.checked ? 'on' : 'off'} size={15} optional={l.optional}/>
                    <span className="ov-chip-text">{l.task.Title}</span>
                </span>)}
            </div>}
        </div>
    </div>;
}

/**
 * 接下来 7 天：按天排。前面的圆圈能勾：例行事项是提前完成那一次，普通任务直接完成。点文字跳到清单里。
 */
function Agenda(props: {
    items: FocusItem[], today: Dayjs, onJump: (it: FocusItem) => void
    onTaskDone: (ot: OverviewTask, done: boolean) => void
    onAhead: (it: RoutineItem) => void
}) {
    if (props.items.length === 0) return <div className="ov-agenda-empty">没有</div>;
    const days = new Map<number, FocusItem[]>();
    props.items.forEach((it) => days.set(it.timing.sort, [...(days.get(it.timing.sort) ?? []), it]));
    return <div className="ov-days">
        {Array.from(days.keys()).sort((a, b) => a - b).map((n) => {
            const list = days.get(n)!;
            const d = props.today.add(n, 'day');
            return <div key={n} className="ov-day">
                <div className="ov-day-name">
                    <b>{n === 1 ? '明天' : n === 2 ? '后天' : '周' + '日一二三四五六'[d.day()]}</b>
                    <span>{d.format('M/D')}</span>
                </div>
                <div className="ov-day-items">
                    {list.map((it) => <a key={it.key} className={`ov-ag${agendaValue(it) === 'on' ? ' ov-ag-done' : ''}`} onClick={() => props.onJump(it)}>
                        <span className="ov-ag-check" onClick={(e) => {
                            e.stopPropagation();
                            if (it.kind === 'task') props.onTaskDone(it.ot, !it.ot.Task.Done);
                            else if (agendaCanTick(it)) props.onAhead(it);
                        }}>
                            <RoutineCheck value={agendaValue(it)} size={16} disabled={it.kind === 'routine' && !agendaCanTick(it)}/>
                        </span>
                        <span className="ov-ag-title">
                            {it.kind === 'task'
                                ? <>{it.ot.ParentTitle && <span className="ov-row-parent">{it.ot.ParentTitle} ›</span>}{it.ot.Task.Title}</>
                                : <>{it.subTitle && <span className="ov-row-parent">{it.subTitle} ›</span>}{it.title}
                                    {it.owner.ownLeaves.length > 1 && <span className="ov-ag-n">{it.owner.ownLeaves.length} 项</span>}</>}
                        </span>
                        <span className="ov-ag-src">{it.group.Title}</span>
                    </a>)}
                </div>
            </div>;
        })}
    </div>;
}

/** 接下来里一项的勾选状态：例行事项看是否已提前完成。 */
function agendaValue(it: FocusItem): CheckValue {
    if (it.kind === 'task') return it.ot.Task.Done ? 'on' : 'off';
    const leaves = it.owner.ownLeaves;
    const n = leaves.filter(nextDone).length;
    return n > 0 && n === leaves.length ? 'on' : n > 0 ? 'mixed' : 'off';
}

function agendaCanTick(it: RoutineItem): boolean {
    return it.owner.ownLeaves.some((l) => l.canAhead || l.ahead);
}

// ---------------- 收藏卡片 ----------------

/** 收藏入口：弹出一个可搜索的清单列表，点一下就收藏。 */
function FavPicker(props: { candidates: FavCandidate[], onPick: (c: FavCandidate) => void }) {
    const [open, setOpen] = useState(false);
    const [q, setQ] = useState('');
    const list = props.candidates.filter((c) => c.text.toLowerCase().includes(q.trim().toLowerCase()));
    const content = <div className="ov-picker">
        <Input autoFocus allowClear size="small" variant="filled" placeholder="搜索清单或其中一栏"
               value={q} onChange={(e) => setQ(e.target.value)}/>
        <div className="ov-picker-list">
            {list.length === 0 && <div className="ov-picker-empty">没有可收藏的清单</div>}
            {list.map((c) => <div key={c.key} className={`ov-picker-item ${c.subGroup ? 'ov-picker-sub' : ''}`} onClick={() => {
                props.onPick(c);
                setOpen(false);
                setQ('');
            }}>
                {c.subGroup ? <>
                    <span className="ov-picker-title">{c.subGroup.Title || '（未命名）'}</span>
                    {/* 搜索时子分组可能脱离它的分组单独出现，带上分组名 */}
                    {q.trim() && <span className="ov-picker-path">{c.group.Title}</span>}
                </> : <>
                    <span className="ov-picker-title">{c.group.Title}</span>
                    {(c.group.Path ?? []).length > 0 && <span className="ov-picker-path">{(c.group.Path ?? []).join(' / ')}</span>}
                    {c.group.Type === GroupType.Routine && <span className="ov-rblock-kind">例行</span>}
                </>}
            </div>)}
        </div>
    </div>;
    return <Popover open={open} onOpenChange={setOpen} trigger="click" placement="bottomRight" content={content} arrow={false}>
        <Button size="small" type="text" icon={<PlusOutlined/>} className="ov-fav-add">收藏</Button>
    </Popover>;
}

/** 收藏磁贴上的一句状态，按轻重取一条：逾期 > 今天 > 待做 > 做完 / 没开始。 */
interface FavStatus {
    text: string
    tone: 'error' | 'warning' | 'plain' | 'done' | 'muted'
}

function boardStatus(tasks: OverviewTask[], today: Dayjs): FavStatus {
    const left = tasks.filter((t) => !t.Task.Done);
    if (left.length === 0) return {text: tasks.length ? '都做完了' : '没有任务', tone: tasks.length ? 'done' : 'muted'};
    const buckets = left.map((t) => taskTiming(t.Task, today)?.bucket);
    const overdue = buckets.filter((b) => b === 'overdue').length;
    if (overdue) return {text: `${overdue} 项逾期`, tone: 'error'};
    const todayN = buckets.filter((b) => b === 'today').length;
    if (todayN) return {text: `今天 ${todayN} 项`, tone: 'warning'};
    return {text: `${left.length} 项待办`, tone: 'plain'};
}

function routineStatus(model: Model | undefined, onlySubGroup: number): FavStatus {
    if (!model) return {text: '', tone: 'muted'};
    const leaves = onlySubGroup ? model.sgs.filter((s) => s.sg.ID === onlySubGroup).flatMap((s) => s.leaves) : model.leaves;
    const agg = aggregate(leaves);
    if (agg.overdue) return {text: `${agg.overdue} 项逾期`, tone: 'error'};
    if (agg.today) return {text: `今天 ${agg.today} 项`, tone: 'warning'};
    const left = agg.total - agg.done;
    if (left) return {text: `${left} 项待做`, tone: 'plain'};
    if (agg.total) return {text: '都做完了', tone: 'done'};
    if (agg.waiting) return {text: agg.nextStart ? `${shortDate(agg.nextStart)} 开始` : '还没开始', tone: 'muted'};
    return {text: '空清单', tone: 'muted'};
}

/**
 * 收藏磁贴：只是去清单的入口，整块点一下就打开（收藏的是一栏就定位到那一栏）。
 * 不列事项，只给一句状态，看一眼知道要不要点进去。取消收藏在右上角的 ⋯ 里，免得点磁贴时误触。
 */
function FavTile(props: { title: string, path: string[], status: FavStatus, onOpen: () => void, onUnfavorite: () => void }) {
    const {status} = props;
    return <div className="ov-tile" role="link" tabIndex={0} onClick={props.onOpen}
                onKeyDown={(e) => e.key === 'Enter' && props.onOpen()}>
        <div className="ov-tile-top">
            <span className="ov-tile-title">{props.title}</span>
            <span onClick={(e) => e.stopPropagation()}>
                <Dropdown trigger={['click']} menu={{items: [{key: 'unfav', label: '取消收藏', onClick: props.onUnfavorite}]}}>
                    <span className="ov-tile-more"><MoreOutlined/></span>
                </Dropdown>
            </span>
        </div>
        {props.path.length > 0 && <div className="ov-tile-path">{props.path.join(' / ')}</div>}
        <div className={`ov-tile-status ov-tile-${status.tone}`}>
            <i/>{status.text}
            <RightOutlined className="ov-tile-go"/>
        </div>
    </div>;
}

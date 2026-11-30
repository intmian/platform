import dayjs from "dayjs";
import {PRoutineNode, PSubGroup, PTask, RoutineNodeKind} from "./net/protocal";
import {doneMark, evalRound, leafAhead, leafChecked, MANUAL_RULE, parseRule, Round, roundView, RoundView, RoutineRule, shortDate, splitLeafMark, splitMark, undoneMark} from "./routineRule";

/**
 * 例行清单的内存模型：由子分组、任务和节点状态推导出每一层的节奏、这一期和勾选状态。
 * 清单页（Routine.tsx）和总视图（Overview.tsx）共用，保证两边的判断完全一致。
 */

export const nodeKey = (kind: RoutineNodeKind, id: number) => `${kind}:${id}`;

export function defaultNode(kind: RoutineNodeKind, id: number, sgID = 0): PRoutineNode {
    return {Kind: kind, NodeID: id, SubGroupID: sgID, Folder: false, Optional: false, Temp: false, Rule: '', Mark: '', PrevMark: ''};
}

// ---------------- 模型 ----------------

/** 节奏层：设了规则的那一层。继承它的叶子共用这一期。 */
export interface Owner {
    key: string
    rule: RoutineRule
    node: PRoutineNode // 节奏层标记所在的节点
    round: Round
    leafOwner: boolean // 节奏层本身就是一个事项
    ownLeaves: VNode[] // 跟随这一层节奏的叶子
    complete: boolean
    view: RoundView
}

export interface VNode {
    task: PTask
    sgID: number
    node: PRoutineNode
    folder: boolean
    ownRule: RoutineRule | null
    inheritedRule: RoutineRule
    rule: RoutineRule
    owner: Owner
    ownsRhythm: boolean // 这一层自己设了节奏
    optional: boolean
    temp: boolean
    paused: boolean // 自己或某个上级被停用。停用的叶子不进任何 leaves / ownLeaves，所以不参与勾选、进度和逾期
    children: VNode[]
    leaves: VNode[]
    active: boolean // 叶子：所在节奏已开始
    checked: boolean // 叶子
    ahead: boolean // 叶子：已提前完成了下一期（日历规则）
    canAhead: boolean // 叶子：现在可以提前完成（见 routineRule 的 ahead）
}

export interface SgModel {
    sg: PSubGroup
    node: PRoutineNode
    ownRule: RoutineRule | null
    rule: RoutineRule
    owner: Owner
    paused: boolean // 整张卡片被停用
    roots: VNode[]
    leaves: VNode[]
}

export interface Model {
    groupRule: RoutineRule
    groupNode: PRoutineNode
    groupOwner: Owner
    sgs: SgModel[]
    leaves: VNode[]
    owners: Owner[]
    byTask: Map<number, VNode>
}

export function makeOwner(key: string, rule: RoutineRule, node: PRoutineNode, today: string): Owner {
    return {
        key, rule, node, round: evalRound(rule, node.Mark, today), leafOwner: false, ownLeaves: [],
        complete: false, view: {phase: 'manual', label: '', missed: 0},
    };
}

export function buildModel(groupID: number, subGroups: PSubGroup[], tasks: Record<number, PTask[]>,
                    nodes: Record<string, PRoutineNode>, today: string): Model {
    const groupNode = nodes[nodeKey(RoutineNodeKind.Group, groupID)] ?? defaultNode(RoutineNodeKind.Group, groupID);
    const groupRule = parseRule(groupNode.Rule) ?? MANUAL_RULE;
    const groupOwner = makeOwner('g', groupRule, groupNode, today);
    const owners: Owner[] = [groupOwner];
    const byTask = new Map<number, VNode>();

    const sgs: SgModel[] = subGroups.map((sg) => {
        const sgNode = nodes[nodeKey(RoutineNodeKind.SubGroup, sg.ID)] ?? defaultNode(RoutineNodeKind.SubGroup, sg.ID);
        const sgOwn = parseRule(sgNode.Rule);
        const sgOwner = sgOwn ? makeOwner(`s${sg.ID}`, sgOwn, sgNode, today) : groupOwner;
        if (sgOwn) owners.push(sgOwner);
        const kids = new Map<number, PTask[]>();
        (tasks[sg.ID] ?? []).forEach((t) => {
            const arr = kids.get(t.ParentID) ?? [];
            arr.push(t);
            kids.set(t.ParentID, arr);
        });
        kids.forEach((arr) => arr.sort((a, b) => a.Index - b.Index));

        const build = (t: PTask, parentOwner: Owner, inheritedOptional: boolean, inheritedTemp: boolean, inheritedPaused: boolean): VNode => {
            const node = {...(nodes[nodeKey(RoutineNodeKind.Task, t.ID)] ?? defaultNode(RoutineNodeKind.Task, t.ID, sg.ID)), SubGroupID: sg.ID};
            const temp = inheritedTemp || node.Temp;
            // 本次补充没有自己的节奏，跟随上级
            const ownRule = temp ? null : parseRule(node.Rule);
            const owner = ownRule ? makeOwner(`t${t.ID}`, ownRule, node, today) : parentOwner;
            if (ownRule) owners.push(owner);
            const optional = inheritedOptional || node.Optional;
            const paused = inheritedPaused || !!node.Paused;
            const children = (kids.get(t.ID) ?? []).map((c) => build(c, owner, optional, temp, paused));
            const folder = node.Folder || children.length > 0;
            const v: VNode = {
                task: t, sgID: sg.ID, node, folder, ownRule, inheritedRule: parentOwner.rule, rule: owner.rule, owner,
                ownsRhythm: !!ownRule, optional, temp, paused, children, leaves: [], active: false, checked: false, ahead: false, canAhead: false,
            };
            if (!folder && paused) {
                // 停用的叶子：不算数，leaves 留空
            } else if (!folder) {
                v.leaves = [v];
                v.active = !owner.round.waiting;
                const r = owner.round;
                if (ownRule) {
                    owner.leafOwner = true;
                    v.checked = v.active && r.markDone;
                    v.ahead = r.aheadDone;
                } else {
                    v.checked = v.active && leafChecked(r, node.Mark);
                    v.ahead = leafAhead(r, node.Mark);
                }
                // 日历规则：这一期做完了（或第一期还没到）才能先做下一期；after 规则的条件已经在 round.ahead 里
                v.canAhead = !!r.ahead && (r.aheadMode === 'restart' || r.waiting || v.checked);
                owner.ownLeaves.push(v);
            } else {
                v.leaves = children.flatMap((c) => c.leaves);
            }
            byTask.set(t.ID, v);
            return v;
        };
        const sgPaused = !!sgNode.Paused;
        const roots = (kids.get(0) ?? []).map((t) => build(t, sgOwner, false, false, sgPaused));
        return {sg, node: sgNode, ownRule: sgOwn, rule: sgOwner.rule, owner: sgOwner, paused: sgPaused, roots, leaves: roots.flatMap((r) => r.leaves)};
    });

    owners.forEach((o) => {
        const act = o.ownLeaves.filter((l) => l.active);
        const req = act.filter((l) => !l.optional);
        const scope = req.length ? req : act;
        o.complete = o.leafOwner ? o.round.markDone : scope.length > 0 && scope.every((l) => l.checked);
        o.view = roundView(o.round, o.complete, today);
    });
    return {groupRule, groupNode, groupOwner, sgs, leaves: sgs.flatMap((s) => s.leaves), owners, byTask};
}

export interface Agg {
    done: number
    total: number
    reqDone: number
    reqTotal: number
    overdue: number
    today: number
    waiting: number
    nextStart?: string // 最早开始的未开始节奏
}

export function aggregate(leaves: VNode[]): Agg {
    const a: Agg = {done: 0, total: 0, reqDone: 0, reqTotal: 0, overdue: 0, today: 0, waiting: 0};
    leaves.forEach((l) => {
        if (!l.active) {
            a.waiting++;
            const s = l.owner.round.start;
            if (s && (!a.nextStart || s < a.nextStart)) a.nextStart = s;
            return;
        }
        a.total++;
        if (l.checked) a.done++;
        if (!l.optional) {
            a.reqTotal++;
            if (l.checked) a.reqDone++;
        }
        if (!l.checked && l.owner.view.phase === 'overdue') a.overdue++;
        if (!l.checked && l.owner.view.phase === 'today') a.today++;
    });
    return a;
}

/**
 * 叶子变化后同步节奏层的完成记录：这一期做齐了就记下完成日（“完成后 N 天”据此算下次刷新），
 * 取消勾选导致不再齐全时恢复之前的记录。返回需要写入的全部节点（含传入的 changed）。
 */
export function withOwnerSync(groupID: number, subGroups: PSubGroup[], tasks: Record<number, PTask[]>,
                              nodes: Record<string, PRoutineNode>, changed: PRoutineNode[], today: string,
                              drop: Set<number> = new Set()): PRoutineNode[] {
    const map = {...nodes};
    changed.forEach((c) => {
        map[nodeKey(c.Kind, c.NodeID)] = c;
    });
    const nextTasks: Record<number, PTask[]> = {};
    Object.entries(tasks).forEach(([sg, list]) => {
        nextTasks[Number(sg)] = list.filter((t) => !drop.has(t.ID));
    });
    const next = buildModel(groupID, subGroups, nextTasks, map, today);
    const out = new Map<string, PRoutineNode>(changed.map((c) => [nodeKey(c.Kind, c.NodeID), c]));
    next.owners.forEach((o) => {
        if (o.round.manual || o.leafOwner || o.ownLeaves.length === 0) return;
        const key = nodeKey(o.node.Kind, o.node.NodeID);
        const cur = out.get(key) ?? o.node;
        const set = (patch: Partial<PRoutineNode>) => out.set(key, {...cur, ...patch});
        const r = o.round;
        const m = splitMark(cur.Mark);
        const prev = splitMark(cur.PrevMark);

        if (o.rule.kind === 'after') {
            if (r.waiting) return;
            if (o.complete && !r.markDone) {
                // 当前标记是“这一期开始了还没做”（`开始日|`）时，保留更早那条做完的记录，撤销时还能回去
                set({Mark: doneMark(r, today), PrevMark: m.done ? cur.Mark : (cur.PrevMark || cur.Mark)});
            } else if (!o.complete && r.markDone) {
                set({Mark: cur.PrevMark || undoneMark(o.rule, r), PrevMark: ''});
            } else if (!o.complete && !m.done && prev.done && o.ownLeaves.every((l) => !l.checked)
                && dayjs(prev.done).add(o.rule.days, 'day').format('YYYY-MM-DD') > today) {
                // 提前开始的这一轮一项都没做（勾了又取消）：回到之前做完、还没到期的状态
                set({Mark: cur.PrevMark, PrevMark: ''});
            }
            return;
        }

        // 日历规则
        const req = o.ownLeaves.filter((l) => !l.optional);
        const aheadScope = req.length ? req : o.ownLeaves;
        if (r.ahead && aheadScope.every((l) => l.ahead)) {
            if (m.round !== r.ahead) set({Mark: `${r.ahead}|${today}`, PrevMark: cur.Mark});
            return;
        }
        if (!r.waiting && o.complete) {
            if (!r.markDone) set({PrevMark: cur.Mark, Mark: doneMark(r, today)});
            else if (r.aheadDone) {
                // 提前完成的下一期又不齐了：退回“这一期做完”
                const ok = !!prev.round && prev.round >= r.start! && prev.round < r.ahead!;
                set({Mark: ok ? cur.PrevMark : doneMark(r, today), PrevMark: ''});
            }
            return;
        }
        if (r.markDone || r.aheadDone) {
            const ok = r.waiting ? prev.round !== r.ahead : !prev.round || prev.round < r.start!;
            set({Mark: ok ? cur.PrevMark : undoneMark(o.rule, r), PrevMark: ''});
        }
    });
    return Array.from(out.values());
}

export type ToggleMode = 'check' | 'uncheck' | 'ahead' | 'unahead';
export type ToggleResult =
    { changed: PRoutineNode[], mode: ToggleMode, text?: string }
    | { changed: null, waitingStart?: string };

/**
 * 勾选/取消一组叶子要写的节点。
 * - 有没勾的：补齐（这一期）。
 * - 都勾了、而且全是“暂不用做”的（之前做完在等下一次，或第一次还没到）：提前完成下一次；都已提前的就撤回提前。
 * - 其余都勾了：全部取消。
 * forceAhead（关注页“接下来 7 天”）：只做提前完成 / 撤回提前，不碰这一期。
 * 取消一律恢复勾之前的标记（PrevMark）。
 */
export function toggleLeaves(leaves: VNode[], today: string, forceAhead = false): ToggleResult {
    const act = leaves.filter((l) => l.active);
    const now = dayjs().toISOString();
    if (!forceAhead) {
        const pending = act.filter((l) => !l.checked);
        if (pending.length) return {changed: pending.map((l) => checkNode(l, today, now)), mode: 'check'};
        const allRest = leaves.every((l) => leafState(l, today) === 'rest');
        if (!allRest && act.length) return {changed: act.map((l) => uncheckNode(l)), mode: 'uncheck'};
    }
    const cands = leaves.filter((l) => l.ahead || l.canAhead);
    if (cands.length) {
        const todo = cands.filter((l) => !l.ahead);
        if (todo.length) return aheadNodes(todo, today, now);
        return {changed: cands.map(unaheadNode), mode: 'unahead', text: '已撤回提前完成'};
    }
    if (!forceAhead && act.length) return {changed: act.map((l) => uncheckNode(l)), mode: 'uncheck'};
    const w = leaves.find((l) => !l.active);
    return {changed: null, waitingStart: w?.owner.round.start};
}

function checkNode(l: VNode, today: string, now: string): PRoutineNode {
    if (l.ownsRhythm) return {...l.node, PrevMark: l.node.Mark, Mark: doneMark(l.owner.round, today)};
    return {...l.node, PrevMark: l.node.Mark, Mark: now};
}

/** 取消就是撤回上一次勾选：恢复勾之前的标记。没有记录时，节奏层退回“这一期没做”，子项清空。 */
function uncheckNode(l: VNode): PRoutineNode {
    const prev = l.node.PrevMark;
    if (l.ownsRhythm && !l.owner.round.manual) return {...l.node, Mark: prev || undoneMark(l.rule, l.owner.round), PrevMark: ''};
    return {...l.node, Mark: l.owner.round.manual ? '' : prev, PrevMark: ''};
}

function unaheadNode(l: VNode): PRoutineNode {
    return {...l.node, Mark: l.node.PrevMark, PrevMark: ''};
}

function aheadNodes(todo: VNode[], today: string, now: string): ToggleResult {
    const out = new Map<string, PRoutineNode>();
    const put = (n: PRoutineNode, patch: Partial<PRoutineNode>) => out.set(nodeKey(n.Kind, n.NodeID), {...n, ...patch});
    let text = '';
    todo.forEach((l) => {
        const r = l.owner.round;
        if (r.aheadMode === 'next') {
            put(l.node, {PrevMark: l.node.Mark, Mark: l.ownsRhythm ? `${r.ahead}|${today}` : `${now}|${r.ahead}`});
            text ||= `已提前完成 ${shortDate(r.ahead!)} 那一次`;
            return;
        }
        // 完成后 N 天：从今天重新开始
        const days = l.rule.kind === 'after' ? l.rule.days : 0;
        if (l.ownsRhythm) {
            put(l.node, {PrevMark: l.node.Mark, Mark: `${today}|${today}`});
            text ||= `已提前完成，下次 ${shortDate(dayjs(today).add(days, 'day'))}`;
            return;
        }
        put(l.node, {PrevMark: l.node.Mark, Mark: now});
        const o = l.owner;
        const ok = nodeKey(o.node.Kind, o.node.NodeID);
        if (!out.has(ok)) out.set(ok, {...o.node, PrevMark: o.node.Mark, Mark: `${today}|`});
        const all = o.ownLeaves.every((x) => todo.includes(x));
        text ||= all ? `已提前完成，下次 ${shortDate(dayjs(today).add(days, 'day'))}` : '已提前开始新一轮';
    });
    return {changed: Array.from(out.values()), mode: 'ahead', text};
}

/**
 * “下一次”有没有做（暂不用做的勾选框、关注页“接下来”用）：
 * 日历规则看是否已提前完成；完成后 N 天的提前做完后就是今天做完，也算勾上。
 */
export function nextDone(l: VNode): boolean {
    return l.ahead || (l.owner.round.aheadMode === 'restart' && l.checked && !l.canAhead);
}

/**
 * 撤销一次写入：把这些节点放回写之前的样子。
 * 服务端返回的节点不带子分组 ID（为 0），后端保存事项节点时要校验它，所以沿用这次写入时的。
 */
export function undoNodes(changed: PRoutineNode[], before: Record<string, PRoutineNode>): PRoutineNode[] {
    return changed.map((c) => ({...(before[nodeKey(c.Kind, c.NodeID)] ?? defaultNode(c.Kind, c.NodeID)), SubGroupID: c.SubGroupID}));
}

// ---------------- 页面上的三种状态 ----------------

/**
 * 叶子在页面上的归类（只影响摆放，不影响勾选和进度）：
 * - pending：这一期已开始、还没勾
 * - doneToday：今天勾的；手动节奏没有“下一次”，勾了就一直算这一类，直到清空重来
 * - rest：暂不用做，之前就做完了在等下一次，或者第一次还没到
 */
export type LeafState = 'pending' | 'doneToday' | 'rest';

export function leafState(v: VNode, today: string): LeafState {
    if (!v.active || v.ahead) return 'rest';
    if (!v.checked) return 'pending';
    if (v.owner.round.manual) return 'doneToday';
    const done = leafDoneDate(v);
    return !done || done >= today ? 'doneToday' : 'rest';
}

/** 叶子的勾选日期：自己有节奏的记在标记的完成日里，跟随上级的标记就是勾选时间。 */
function leafDoneDate(v: VNode): string {
    if (v.ownsRhythm) return splitMark(v.node.Mark).done;
    return splitLeafMark(v.node.Mark).date;
}

/** 暂不用做的叶子下一次要做的日子：做完的看下次刷新，没开始的看开始日，已提前的看再下一次。 */
export function restDate(v: VNode): string {
    if (v.ahead) return v.owner.round.after ?? '';
    return (v.active ? v.owner.round.next : v.owner.round.start) ?? '';
}

/**
 * 恢复一个停用的卡片或事项时要写的节点。
 * 原则是“从现在重新开始”，不翻旧账：
 * - 跟随上级节奏的事项直接回到上级的这一期里，算没做；
 * - 这一层里自己设了节奏的：这一期还在期限内就算这一期待做；已经过了期限就跳过这一期，等下次刷新；
 *   “完成后 N 天”的从今天开始算。
 * 返回值还要再过一遍 withOwnerSync。
 */
export function resumeNodes(groupID: number, subGroups: PSubGroup[], tasks: Record<number, PTask[]>,
                            nodes: Record<string, PRoutineNode>, target: PRoutineNode, today: string): PRoutineNode[] {
    const own: PRoutineNode = {...target, Paused: false};
    const model = buildModel(groupID, subGroups, tasks, {...nodes, [nodeKey(own.Kind, own.NodeID)]: own}, today);
    const out = new Map<string, PRoutineNode>([[nodeKey(own.Kind, own.NodeID), own]]);
    const put = (n: PRoutineNode, patch: Partial<PRoutineNode>) => {
        const key = nodeKey(n.Kind, n.NodeID);
        out.set(key, {...(out.get(key) ?? n), ...patch});
    };

    // 这一层下面所有恢复过来的节点（里面仍然单独停用着的不动）
    const sgm = own.Kind === RoutineNodeKind.SubGroup ? model.sgs.find((s) => s.sg.ID === own.NodeID) : undefined;
    const root = own.Kind === RoutineNodeKind.Task ? model.byTask.get(own.NodeID) : undefined;
    const all: VNode[] = [];
    const walk = (v: VNode) => {
        if (v.paused) return;
        all.push(v);
        v.children.forEach(walk);
    };
    (sgm ? sgm.roots : root ? [root] : []).forEach(walk);

    const owners = new Set<Owner>();
    if (sgm?.ownRule) owners.add(sgm.owner);
    all.forEach((v) => {
        if (v.ownsRhythm) owners.add(v.owner);
    });
    const now = dayjs().toISOString();
    // 跟随外面节奏的叶子：清掉旧勾选，回到那一期里待做
    all.forEach((v) => {
        if (!v.folder && !owners.has(v.owner)) put(v.node, {Mark: '', PrevMark: ''});
    });
    owners.forEach((o) => {
        if (o.rule.kind === 'manual') return;
        if (o.rule.kind === 'after') {
            put(o.node, {Mark: `${today}|`, PrevMark: ''});
            if (!o.leafOwner) o.ownLeaves.forEach((l) => put(l.node, {Mark: '', PrevMark: ''}));
            return;
        }
        const undone = undoneMark(o.rule, o.round);
        const round = evalRound(o.rule, undone, today);
        const expired = !round.waiting && !!round.deadline && round.deadline < today;
        put(o.node, {Mark: expired ? doneMark(round, today) : undone, PrevMark: ''});
        // 节奏层的完成记录要和叶子的勾选对得上，否则会被 withOwnerSync 改回去
        if (!o.leafOwner) o.ownLeaves.forEach((l) => put(l.node, {Mark: expired ? now : '', PrevMark: ''}));
    });
    return Array.from(out.values());
}

import {afterEach, describe, expect, it, vi} from "vitest";
import {buildModel, defaultNode, leafState, Model, nodeKey, toggleLeaves, withOwnerSync} from "./routineModel";
import {PRoutineNode, PSubGroup, PTask, RoutineNodeKind} from "./net/protocal";
import {EmptyGoTimeStr} from "../common/tool";

/** 提前完成和取消勾选：一份清单在几天里来回勾，检查每天看到的状态。 */

const G = 1;
const SG = 11;
const subGroups: PSubGroup[] = [{ID: SG, Title: "卡片", Note: "", Index: 1}];

let nextID = 100;

function task(p: Partial<PTask> = {}): PTask {
    return {
        ID: nextID++, Title: "t", Note: "", Index: 0, Tags: null, Done: false, ParentID: 0,
        TaskType: 0, Started: true, BeginTime: EmptyGoTimeStr, EndTime: EmptyGoTimeStr, Wait4: "",
        ...p,
    };
}

const weekly = JSON.stringify({kind: "day", every: 7, start: "2026-11-23"}); // 每周一
const after10 = JSON.stringify({kind: "after", days: 10, start: "2026-11-01"});

/** 一份清单：tasks + nodes，模拟页面上的勾选（toggle → withOwnerSync → 写回）。 */
class Sheet {
    tasks: PTask[];
    nodes: Record<string, PRoutineNode> = {};

    constructor(tasks: PTask[], nodes: Partial<PRoutineNode>[]) {
        this.tasks = tasks;
        nodes.forEach((n) => {
            const full = {...defaultNode(n.Kind!, n.NodeID!, SG), ...n};
            this.nodes[nodeKey(full.Kind, full.NodeID)] = full;
        });
    }

    model(today: string): Model {
        return buildModel(G, subGroups, {[SG]: this.tasks}, this.nodes, today);
    }

    leaf(today: string, id: number) {
        return this.model(today).byTask.get(id)!;
    }

    toggle(today: string, ids: number[], force = false) {
        at(today);
        const m = this.model(today);
        const ret = toggleLeaves(ids.map((id) => m.byTask.get(id)!), today, force);
        if (!ret.changed) return ret;
        withOwnerSync(G, subGroups, {[SG]: this.tasks}, this.nodes, ret.changed, today).forEach((c) => {
            this.nodes[nodeKey(c.Kind, c.NodeID)] = c;
        });
        return ret;
    }

    node(kind: RoutineNodeKind, id: number) {
        return this.nodes[nodeKey(kind, id)];
    }
}

/** 把“现在”拨到某天中午（叶子的勾选时间取当前时间）。 */
function at(day: string) {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(`${day}T12:00:00`));
}

afterEach(() => {
    vi.useRealTimers();
});

describe("自己有节奏的事项（每周）", () => {
    const item = () => {
        const t = task({Title: "浇花"});
        return {t, s: new Sheet([t], [{Kind: RoutineNodeKind.Task, NodeID: t.ID, Rule: weekly, Mark: "2026-11-23|2026-11-24"}])};
    };

    it("这一期做完后可以提前完成下一期，到了那天直接是已完成", () => {
        const {t, s} = item();
        const v = s.leaf("2026-11-26", t.ID);
        expect(leafState(v, "2026-11-26")).toBe("rest");
        expect(v.canAhead).toBe(true);

        const ret = s.toggle("2026-11-26", [t.ID]);
        expect(ret.changed && ret.mode).toBe("ahead");
        expect(s.node(RoutineNodeKind.Task, t.ID).Mark).toBe("2026-11-30|2026-11-26");

        const now = s.leaf("2026-11-26", t.ID);
        expect(now.checked).toBe(true); // 这一期仍算做完
        expect(now.ahead).toBe(true);
        expect(now.owner.view.label).toBe("11/30 已提前");

        const mon = s.leaf("2026-11-30", t.ID);
        expect(mon.checked).toBe(true);
        expect(mon.owner.view.label).toBe("下次 12/7");

        const next = s.leaf("2026-12-07", t.ID);
        expect(next.checked).toBe(false);
        expect(next.owner.round.missed).toBe(0);
    });

    it("最多提前一期，再点一次是撤回提前，回到原来的记录", () => {
        const {t, s} = item();
        s.toggle("2026-11-26", [t.ID]);
        const ret = s.toggle("2026-11-26", [t.ID]);
        expect(ret.changed && ret.mode).toBe("unahead");
        expect(s.node(RoutineNodeKind.Task, t.ID).Mark).toBe("2026-11-23|2026-11-24");
        expect(s.leaf("2026-11-30", t.ID).checked).toBe(false);
    });

    it("第一期还没到也能提前完成", () => {
        const t = task();
        const rule = JSON.stringify({kind: "day", every: 7, start: "2026-12-01"});
        const s = new Sheet([t], [{Kind: RoutineNodeKind.Task, NodeID: t.ID, Rule: rule}]);
        s.toggle("2026-11-26", [t.ID]);
        const v = s.leaf("2026-11-26", t.ID);
        expect(v.active).toBe(false);
        expect(v.ahead).toBe(true);
        expect(v.owner.view.label).toBe("12/1 已提前");
        expect(s.leaf("2026-12-01", t.ID).checked).toBe(true);
    });

    it("今天勾的点一下还是取消，恢复上一次的记录", () => {
        const t = task();
        const s = new Sheet([t], [{Kind: RoutineNodeKind.Task, NodeID: t.ID, Rule: weekly, Mark: "2026-11-16|2026-11-17"}]);
        s.toggle("2026-11-24", [t.ID]);
        expect(s.leaf("2026-11-24", t.ID).checked).toBe(true);
        const ret = s.toggle("2026-11-24", [t.ID]);
        expect(ret.changed && ret.mode).toBe("uncheck");
        expect(s.node(RoutineNodeKind.Task, t.ID).Mark).toBe("2026-11-16|2026-11-17");
    });
});

describe("分组里跟随节奏的子项（每周）", () => {
    const sheet = () => {
        const g = task({Title: "大扫除"});
        const a = task({ParentID: g.ID, Title: "拖地"});
        const b = task({ParentID: g.ID, Title: "擦窗"});
        const s = new Sheet([g, a, b], [
            {Kind: RoutineNodeKind.Task, NodeID: g.ID, Rule: weekly, Mark: "2026-11-23|2026-11-24"},
            {Kind: RoutineNodeKind.Task, NodeID: a.ID, Mark: "2026-11-24T10:00:00.000Z"},
            {Kind: RoutineNodeKind.Task, NodeID: b.ID, Mark: "2026-11-24T11:00:00.000Z"},
        ]);
        return {g, a, b, s};
    };

    it("只提前一项：这一期不受影响，到了下一期这一项已勾、另一项要做", () => {
        const {g, a, b, s} = sheet();
        s.toggle("2026-11-26", [a.ID]);
        expect(s.node(RoutineNodeKind.Task, g.ID).Mark).toBe("2026-11-23|2026-11-24");
        const m = s.model("2026-11-26");
        expect(m.byTask.get(a.ID)!.ahead).toBe(true);
        expect(m.byTask.get(a.ID)!.checked).toBe(true);
        expect(m.byTask.get(g.ID)!.owner.complete).toBe(true);

        const mon = s.model("2026-11-30");
        expect(mon.byTask.get(a.ID)!.checked).toBe(true);
        expect(mon.byTask.get(b.ID)!.checked).toBe(false);
    });

    it("全部提前：节奏层记成下一期做完；撤回一项退回这一期做完", () => {
        const {g, a, b, s} = sheet();
        s.toggle("2026-11-26", [a.ID, b.ID]);
        expect(s.node(RoutineNodeKind.Task, g.ID).Mark).toBe("2026-11-30|2026-11-26");
        expect(s.model("2026-11-26").byTask.get(g.ID)!.owner.view.label).toBe("11/30 已提前");
        expect(s.model("2026-11-30").byTask.get(g.ID)!.owner.complete).toBe(true);

        s.toggle("2026-11-26", [b.ID]);
        expect(s.node(RoutineNodeKind.Task, g.ID).Mark).toBe("2026-11-23|2026-11-24");
        expect(s.node(RoutineNodeKind.Task, b.ID).Mark).toBe("2026-11-24T11:00:00.000Z");
        const m = s.model("2026-11-26");
        expect(m.byTask.get(b.ID)!.checked).toBe(true); // 这一期的勾还在
        expect(m.byTask.get(g.ID)!.owner.complete).toBe(true);
    });

    it("取消今天勾的子项：恢复上一次，但这一期算没做", () => {
        const g = task();
        const a = task({ParentID: g.ID});
        const s = new Sheet([g, a], [
            {Kind: RoutineNodeKind.Task, NodeID: g.ID, Rule: weekly, Mark: "2026-11-16|2026-11-17"},
            {Kind: RoutineNodeKind.Task, NodeID: a.ID, Mark: "2026-11-17T10:00:00.000Z"},
        ]);
        s.toggle("2026-11-24", [a.ID]);
        expect(s.node(RoutineNodeKind.Task, g.ID).Mark.startsWith("2026-11-23|")).toBe(true);
        s.toggle("2026-11-24", [a.ID]);
        expect(s.node(RoutineNodeKind.Task, a.ID).Mark).toBe("2026-11-17T10:00:00.000Z");
        expect(s.node(RoutineNodeKind.Task, g.ID).Mark).toBe("2026-11-16|2026-11-17");
        expect(s.leaf("2026-11-24", a.ID).checked).toBe(false);
    });
});

describe("完成后 N 天（顺延）", () => {
    it("事项提前做：从今天重新算；当天再点是取消，回到原来的到期日", () => {
        const t = task();
        const s = new Sheet([t], [{Kind: RoutineNodeKind.Task, NodeID: t.ID, Rule: after10, Mark: "2026-11-10|2026-11-20"}]);
        expect(s.leaf("2026-11-26", t.ID).owner.round.next).toBe("2026-11-30");
        const ret = s.toggle("2026-11-26", [t.ID]);
        expect(ret.changed && ret.text).toBe("已提前完成，下次 12/6");
        expect(s.leaf("2026-11-26", t.ID).owner.round.next).toBe("2026-12-06");

        s.toggle("2026-11-26", [t.ID]);
        expect(s.node(RoutineNodeKind.Task, t.ID).Mark).toBe("2026-11-10|2026-11-20");
    });

    it("今天刚做完的不能再提前", () => {
        const t = task();
        const s = new Sheet([t], [{Kind: RoutineNodeKind.Task, NodeID: t.ID, Rule: after10, Mark: "2026-11-26|2026-11-26"}]);
        expect(s.leaf("2026-11-26", t.ID).canAhead).toBe(false);
    });

    it("分组提前勾一项：新一轮从今天开始；取消这一项回到之前做完的状态", () => {
        const g = task();
        const a = task({ParentID: g.ID});
        const b = task({ParentID: g.ID});
        const s = new Sheet([g, a, b], [
            {Kind: RoutineNodeKind.Task, NodeID: g.ID, Rule: after10, Mark: "2026-11-10|2026-11-20"},
            {Kind: RoutineNodeKind.Task, NodeID: a.ID, Mark: "2026-11-20T10:00:00.000Z"},
            {Kind: RoutineNodeKind.Task, NodeID: b.ID, Mark: "2026-11-20T11:00:00.000Z"},
        ]);
        const ret = s.toggle("2026-11-26", [a.ID]);
        expect(ret.changed && ret.text).toBe("已提前开始新一轮");
        expect(s.node(RoutineNodeKind.Task, g.ID).Mark).toBe("2026-11-26|");
        let m = s.model("2026-11-26");
        expect(m.byTask.get(b.ID)!.checked).toBe(false);
        expect(m.byTask.get(g.ID)!.owner.view.phase).toBe("today");

        // 两项都做完：下次从今天算；撤回一项能回到之前的完成记录
        s.toggle("2026-11-26", [b.ID]);
        expect(s.node(RoutineNodeKind.Task, g.ID).Mark).toBe("2026-11-26|2026-11-26");
        s.toggle("2026-11-26", [b.ID]);
        s.toggle("2026-11-26", [a.ID]);
        expect(s.node(RoutineNodeKind.Task, g.ID).Mark).toBe("2026-11-10|2026-11-20");
        m = s.model("2026-11-26");
        expect(m.byTask.get(g.ID)!.owner.complete).toBe(true);
        expect(m.byTask.get(g.ID)!.owner.round.next).toBe("2026-11-30");
    });
});

describe("关注页“接下来”里的勾选（只提前，不碰这一期）", () => {
    it("每天的事今天刚做完，点明天那一项是提前完成明天，不会取消今天", () => {
        const t = task();
        const daily = JSON.stringify({kind: "day", every: 1, start: "2026-01-01"});
        const s = new Sheet([t], [{Kind: RoutineNodeKind.Task, NodeID: t.ID, Rule: daily, Mark: "2026-11-26|2026-11-26"}]);
        const ret = s.toggle("2026-11-26", [t.ID], true);
        expect(ret.changed && ret.mode).toBe("ahead");
        expect(s.node(RoutineNodeKind.Task, t.ID).Mark).toBe("2026-11-27|2026-11-26");
        expect(s.leaf("2026-11-26", t.ID).checked).toBe(true);
        expect(s.leaf("2026-11-27", t.ID).checked).toBe(true);
    });
});

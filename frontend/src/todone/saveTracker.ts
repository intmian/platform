import {PRoutineNode, RoutineNodeKind} from "./net/protocal";
import type {VNode} from "./routineModel";

export interface SaveItem {
    key: string
    title: string
}

// 整组补齐可能只改了一项。只跟踪实际勾选的叶子，不算跟着同步进度的上级。
export function toggleItems(leaves: VNode[], changed: PRoutineNode[]): SaveItem[] {
    const ids = new Set(changed.filter((n) => n.Kind === RoutineNodeKind.Task).map((n) => n.NodeID));
    return leaves.filter((l) => ids.has(l.task.ID)).map(({task}) => ({
        key: `routine:${task.ID}`, title: task.Title,
    }));
}

// 关注页和清单页共用。标题只用于展示，改名、同名都不影响匹配。
const failures = new Map<string, string>();
const latest = new Map<string, symbol>();
const listeners = new Set<() => void>();
let pending = 0;
let startedAt = 0;
let snapshot = {pending, fails: [] as string[], saved: null as {start: number, end: number} | null};

export function getSaveStatus() {
    return snapshot;
}

export function subscribeSaveStatus(listener: () => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
}

function emit(success = false) {
    // 极快的请求可能在 React 首次渲染前就完成，保留这次保存的起止时间供胶囊播放回执。
    const saved = success && !pending && !failures.size ? {start: startedAt, end: Date.now()} : null;
    snapshot = {pending, fails: Array.from(failures.values()), saved};
    listeners.forEach((l) => l());
}

export function clearFails() {
    failures.clear();
    emit();
}

export async function trackSave<T extends {ok: boolean}>(request: Promise<T>, items: SaveItem[]): Promise<T> {
    const token = Symbol();
    for (const item of items) latest.set(item.key, token);
    if (!pending) startedAt = Date.now();
    pending++;
    emit();
    let ok = false;
    try {
        const result = await request;
        ok = result.ok;
        return result;
    } finally {
        for (const {key, title} of items) {
            // 弱网时旧请求可能最后才返回。逐项判断，整组和单项只会部分重叠。
            if (latest.get(key) !== token) continue;
            latest.delete(key);
            if (ok) failures.delete(key);
            else failures.set(key, title || '未命名事项');
        }
        pending--;
        emit(true);
    }
}

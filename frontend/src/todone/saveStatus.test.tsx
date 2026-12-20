import {act} from "react";
import {createRoot} from "react-dom/client";
import {afterEach, describe, expect, it, vi} from "vitest";
import {SaveBadge} from "./saveStatus";
import {clearFails, getSaveStatus, toggleItems, trackSave} from "./saveTracker";
import {defaultNode, type VNode} from "./routineModel";
import {RoutineNodeKind} from "./net/protocal";

const a = {key: 'routine:1', title: '清理猫砂盆'};
const b = {key: 'routine:2', title: '清理猫碗'};
const result = (ok: boolean) => Promise.resolve({ok});

function delayed() {
    let finish!: (ok: boolean) => void;
    const request = new Promise<{ok: boolean}>((resolve) => {
        finish = (ok) => resolve({ok});
    });
    return {request, finish};
}

afterEach(() => {
    clearFails();
    vi.useRealTimers();
    vi.unstubAllGlobals();
});

describe('保存提示', () => {
    it('整组补齐时只提示实际改动的叶子，重新保存成功即清除', async () => {
        const leaves = [a, b].map((item, i) => ({task: {ID: i + 1, Title: item.title}} as VNode));
        const items = toggleItems(leaves, [defaultNode(RoutineNodeKind.Task, 1), defaultNode(RoutineNodeKind.SubGroup, 2)]);
        await trackSave(result(false), items);
        expect(getSaveStatus().fails).toEqual([a.title]);
        await trackSave(result(true), [{...a, title: '改过名'}, b]);
        expect(getSaveStatus().fails).toEqual([]);
    });

    it('重名和其他类型的事项互不影响，重复失败只记一次', async () => {
        await trackSave(result(false), [a, b]);
        await trackSave(result(false), [a]);
        await trackSave(result(true), [{key: 't1', title: a.title}, {...b, title: a.title}]);
        expect(getSaveStatus().fails).toEqual([a.title]);
    });

    it('整组请求晚到的失败，不能盖掉后一次单项成功', async () => {
        const old = delayed();
        const first = trackSave(old.request, [a, b]);
        await trackSave(result(true), [a]);
        expect(getSaveStatus().pending).toBe(1);
        old.finish(false);
        await first;
        expect(getSaveStatus()).toMatchObject({pending: 0, fails: [b.title], saved: null});
    });

    it('晚到的成功不能清掉新失败', async () => {
        const old = delayed();
        const first = trackSave(old.request, [a]);
        await trackSave(result(false), [a]);
        old.finish(true);
        await first;
        expect(getSaveStatus().fails).toEqual([a.title]);
    });

    it('慢请求显示保存中，超时后可查看全部事项，重试只消除对应的提醒', async () => {
        vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
        vi.useFakeTimers();
        const host = document.createElement('div');
        const root = createRoot(host);
        try {
            act(() => root.render(<SaveBadge/>));
            const slow = delayed();
            let save!: Promise<{ok: boolean}>;
            act(() => { save = trackSave(slow.request, [a, b]); });
            expect(host.textContent).toBe('');
            act(() => vi.advanceTimersByTime(1500));
            expect(host.textContent).toContain('保存中');
            await act(async () => {
                vi.advanceTimersByTime(8500);
                slow.finish(false);
                await save;
            });
            expect(host.textContent).toContain('2 项保存未确认');
            act(() => host.querySelector('button')!.click());
            expect(Array.from(host.querySelectorAll('li'), (li) => li.textContent)).toEqual([a.title, b.title]);
            await act(async () => { await trackSave(result(true), [a]); });
            expect(host.textContent).not.toContain(a.title);
            expect(host.textContent).toContain(b.title);
            await act(async () => { await trackSave(result(true), [b]); });
            expect(host.querySelector('.err')).toBeNull();
            act(() => vi.advanceTimersByTime(1000));
            expect(host.querySelector('.ok')).toBeTruthy();
        } finally {
            act(() => root.unmount());
        }
    });
});

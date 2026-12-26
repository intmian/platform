import {describe, expect, it} from 'vitest';
import {parseLibraryExtra, serializeLibraryExtra} from './libraryUtil';

describe('Library 敏感标记', () => {
    it('旧作品默认可见，标记和取消都不改周目或作品时间', () => {
        const original = parseLibraryExtra(JSON.stringify({
            createdAt: '2026-01-10T00:00:00Z',
            updatedAt: '2026-01-15T00:00:00Z',
            rounds: [{id: 'first', name: '首周目', startTime: '2026-01-10T00:00:00Z', logs: []}],
        }));
        expect(original.isSensitive).toBe(false);
        const marked = parseLibraryExtra(serializeLibraryExtra({...original, isSensitive: true}));
        expect(marked.isSensitive).toBe(true);
        const edited = parseLibraryExtra(serializeLibraryExtra({...marked, author: '作者'}));
        expect(edited.isSensitive).toBe(true);
        const cleared = parseLibraryExtra(serializeLibraryExtra({...edited, isSensitive: false}));
        expect(cleared).toMatchObject({...original, author: '作者'});
    });
});

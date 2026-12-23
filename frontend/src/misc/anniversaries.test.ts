import {describe, expect, it} from 'vitest';
import dayjs from 'dayjs';
import {anniversaryStats, nearestAnniversary} from './anniversaries';

describe('纪念日', () => {
    const met = dayjs('2022-12-18');

    it('闰年周年的前一天，晚上也还差一天', () => {
        expect(anniversaryStats(met, dayjs('2024-12-17 23:59'))).toEqual({
            years: 2, elapsed: 730, remaining: 1,
        });
    });

    it('周年当天整天都显示当天，次日才开始算下一年', () => {
        expect(anniversaryStats(met, dayjs('2026-12-18 18:00'))).toEqual({
            years: 4, elapsed: 1461, remaining: 0,
        });
        expect(anniversaryStats(met, dayjs('2026-12-19'))).toEqual({
            years: 5, elapsed: 1462, remaining: 364,
        });
    });

    it.each([
        ['2026-07-20', '婚礼'],
        ['2026-07-21', '领证'],
        ['2026-10-24', '领证'],
        ['2026-10-25', '初识'],
        ['2026-12-18', '初识'],
        ['2026-12-23', '婚礼'],
    ])('%s 默认选中最近的%s纪念日', (today, name) => {
        expect(nearestAnniversary(dayjs(today)).name).toBe(name);
    });
});

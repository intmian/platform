import dayjs, {Dayjs} from 'dayjs';

export const anniversaries = [
    {name: '初识', date: dayjs('2022-12-18'), since: '我们已经认识', suffix: '天了'},
    {name: '领证', date: dayjs('2024-10-24'), since: '我们领证已经', suffix: '天了'},
    {name: '婚礼', date: dayjs('2025-07-20'), since: '从婚礼那天起，已过了', suffix: '天'},
];

export function anniversaryStats(date: Dayjs, now: Dayjs) {
    const today = now.startOf('day');
    const thisYear = date.year(today.year());
    const next = thisYear.isBefore(today) ? thisYear.add(1, 'year') : thisYear;
    return {
        elapsed: today.diff(date, 'day'),
        remaining: next.diff(today, 'day'),
        years: next.year() - date.year(),
    };
}

export function nearestAnniversary(today: Dayjs) {
    return anniversaries.reduce((nearest, event) =>
        anniversaryStats(event.date, today).remaining < anniversaryStats(nearest.date, today).remaining
            ? event : nearest);
}

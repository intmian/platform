import {useEffect, useState} from 'react';
import {Calendar, ConfigProvider, ThemeConfig} from 'antd';
import dayjs, {Dayjs} from 'dayjs';
import {useAppActive} from '../shell/runtime';
import {anniversaries, anniversaryStats, nearestAnniversary} from './anniversaries';
import {CrystalHeart, FloatingHearts} from './LoveHearts';
import './love.css';

const calendarTheme: ThemeConfig = {
    token: {
        colorPrimary: '#de3763',
        colorText: '#542c3e',
        colorBorder: '#f2e4ea',
        controlHeightSM: 30,
    },
    components: {Calendar: {miniContentHeight: 232}},
};

function useToday() {
    const [today, setToday] = useState(() => dayjs().startOf('day'));
    function refresh() {
        const current = dayjs().startOf('day');
        setToday(previous => current.isSame(previous) ? previous : current);
    }
    useAppActive(refresh);
    useEffect(() => {
        const timer = window.setTimeout(refresh, today.add(1, 'day').diff(dayjs()) + 100);
        document.addEventListener('visibilitychange', refresh);
        return () => {
            window.clearTimeout(timer);
            document.removeEventListener('visibilitychange', refresh);
        };
    }, [today]);
    return today;
}

export default function Anniversary() {
    const today = useToday();
    const [selection, setSelection] = useState<typeof anniversaries[number] | null>(null);
    const event = selection ?? nearestAnniversary(today);
    // 翻看日历只改变当前浏览的日期，倒计时始终跟着所选纪念日。
    const [viewDate, setViewDate] = useState<Dayjs | null>(null);
    const [mode, setMode] = useState<'month' | 'year'>('month');
    const {remaining, elapsed, years} = anniversaryStats(event.date, today);
    const title = event.name + ('零一二三四五六七八九十'[years] ?? years) + '周年';

    return <main className="love-page">
        <FloatingHearts/>
        <div className="love-center">
            <CrystalHeart/>
            <h1>爱你宝宝</h1>
            <div className="love-count" aria-live="polite">
                {remaining === 0
                    ? <>今天是我们的<strong>{title}</strong></>
                    : <>距离{title}还有 <strong>{remaining}</strong> 天</>}
            </div>
            <div className="love-panel">
                <div className="love-events" role="group" aria-label="选择纪念日">
                    {anniversaries.map(item =>
                        <button type="button" key={item.name} aria-pressed={event === item} onClick={() => {
                            setSelection(item);
                            setViewDate(null);
                            setMode('month');
                        }}>
                            {item.name}
                            <time dateTime={item.date.format('YYYY-MM-DD')}>{item.date.format('YYYY.MM.DD')}</time>
                        </button>)}
                </div>
                <ConfigProvider theme={calendarTheme}>
                    <Calendar fullscreen={false} value={viewDate ?? event.date} mode={mode}
                              onPanelChange={(_, nextMode) => setMode(nextMode)}
                              onSelect={(date, {source}) => {
                                  setViewDate(date);
                                  if (source === 'month') setMode('month');
                              }}/>
                </ConfigProvider>
            </div>
            <p className="love-since">{event.since} <strong>{elapsed}</strong> {event.suffix}</p>
        </div>
    </main>;
}

import {useEffect, useState, useSyncExternalStore} from "react";
import {theme} from "antd";
import {clearFails, getSaveStatus, subscribeSaveStatus} from "./saveTracker";
import "./saveStatus.css";

// 时间都按“快速连点能合并成一次”来定：最后一个请求回来后再多转一会儿，
// 这期间再点一下，胶囊接着转，不会先打个对勾又转起来。
const MIN_SPIN = 900;   // 最少转这么久
const QUIET = 600;      // 全部回来后再等这么久才打对勾
const SLOW_SAVE = 1500;  // 弱网下明确告诉用户还在等保存结果
const CHECK_HOLD = 1000;
const FADE = 400;

type Phase = 'hide' | 'spin' | 'ok' | 'fade';

export function SaveBadge() {
    const {pending, fails, saved} = useSyncExternalStore(subscribeSaveStatus, getSaveStatus);
    const {token} = theme.useToken();
    const [phase, setPhase] = useState<Phase>('hide');
    const [open, setOpen] = useState(false);
    const [slow, setSlow] = useState(false);
    const saving = pending > 0;
    useEffect(() => {
        if (!saving) {
            setSlow(false);
            return;
        }
        const timer = window.setTimeout(() => setSlow(true), SLOW_SAVE);
        return () => window.clearTimeout(timer);
    }, [saving]);

    // 最后一次保存确认后才显示对勾。新请求进来时取消之前的动画。
    useEffect(() => {
        if (!saved) {
            setPhase('hide');
            return;
        }
        const delay = Math.max(saved.start + MIN_SPIN, saved.end + QUIET) - Date.now();
        if (delay + CHECK_HOLD + FADE <= 0) return; // 重新进入页面时不重播旧回执
        setPhase('spin');
        const check = window.setTimeout(() => setPhase('ok'), delay);
        const fade = window.setTimeout(() => setPhase('fade'), delay + CHECK_HOLD);
        const hide = window.setTimeout(() => setPhase('hide'), delay + CHECK_HOLD + FADE);
        return () => {
            window.clearTimeout(check);
            window.clearTimeout(fade);
            window.clearTimeout(hide);
        };
    }, [saved]);

    useEffect(() => {
        if (!fails.length) setOpen(false);
    }, [fails.length]);

    const showErr = fails.length > 0 && !saving;
    const spinning = saving || phase === 'spin';
    const visible = spinning || phase === 'ok';
    const cls = showErr ? 'todone-save show err' : `todone-save ${visible ? 'show' : ''} ${saving ? 'spin' : phase}`;
    const style = {
        '--ts-bg': token.colorBgElevated,
        '--ts-border': token.colorBorderSecondary,
        '--ts-text': token.colorTextSecondary,
        '--ts-ok': token.colorSuccess,
        '--ts-err': token.colorError,
        '--ts-err-bg': token.colorErrorBg,
        '--ts-err-border': token.colorErrorBorder,
    } as React.CSSProperties;

    if (showErr) {
        const summary = fails.length === 1 ? `保存未确认 · ${fails[0]}` : `${fails.length} 项保存未确认`;
        if (!open) return <button type="button" className={cls} style={style} onClick={() => setOpen(true)}
                                 aria-label={`${summary}，查看详情`}>
            <ErrIcon/>
            <span className="todone-save-text">{summary}</span>
        </button>;
        return <div className={cls + ' expanded'} style={style}>
            <div className="todone-save-heading"><ErrIcon/>保存未确认，请刷新核对</div>
            <ul>{fails.map((name, i) => <li key={i}>{name}</li>)}</ul>
            <button type="button" onClick={clearFails}>知道了</button>
        </div>;
    }

    return <div className={cls} style={style} role="status" aria-label={spinning ? '保存中' : visible ? '已保存' : undefined}>
        {spinning ? <SpinIcon/> : <CheckIcon/>}
        {saving && slow && <span>保存中…</span>}
    </div>;
}

function SpinIcon() {
    return <svg viewBox="0 0 16 16" className="todone-save-spin">
        <circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" strokeOpacity=".2" strokeWidth="2"/>
        <path d="M8 2a6 6 0 0 1 6 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
    </svg>;
}

function CheckIcon() {
    return <svg viewBox="0 0 16 16">
        <path className="todone-save-check" d="M3.8 8.4l2.7 2.6 5.5-5.6" fill="none" stroke="currentColor" strokeWidth="2"
              strokeLinecap="round" strokeLinejoin="round"/>
    </svg>;
}

function ErrIcon() {
    return <svg viewBox="0 0 16 16">
        <circle cx="8" cy="8" r="7" fill="none" stroke="currentColor" strokeWidth="1.6"/>
        <path d="M8 4.5v4.2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/>
        <circle cx="8" cy="11.3" r="1" fill="currentColor"/>
    </svg>;
}

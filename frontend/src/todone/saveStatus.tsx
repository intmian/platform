import {useEffect, useState, useSyncExternalStore} from "react";
import {theme} from "antd";
import "./saveStatus.css";

// 右下角的保存胶囊：例行清单和关注页的勾选是“界面先变、请求后发”，这里给一个看得见的回执。
// 全局只有一份状态（还在路上的请求数、没存上的事项名），胶囊在 Todone 外层挂一次。

let pending = 0;
let fails: string[] = [];
let snapshot = {pending, fails};
const listeners = new Set<() => void>();

function emit() {
    snapshot = {pending, fails};
    listeners.forEach((l) => l());
}

/** 记下一个保存请求，胶囊在它回来之前一直转。 */
export function trackSave<T>(p: Promise<T>): Promise<T> {
    pending++;
    emit();
    return p.finally(() => {
        pending--;
        emit();
    });
}

/** 有事项没存上、已经撤回：胶囊变成红色感叹号，点开能看到是哪几项。 */
export function reportSaveFailed(names: string[]) {
    const named = names.filter(Boolean);
    const add = (named.length ? named : ['改动']).filter((n) => !fails.includes(n));
    fails = [...fails, ...add];
    emit();
}

function clearFails() {
    fails = [];
    emit();
}

function useSaveStatus() {
    return useSyncExternalStore((l) => {
        listeners.add(l);
        return () => listeners.delete(l);
    }, () => snapshot);
}

// 时间都按“快速连点能合并成一次”来定：最后一个请求回来后再多转一会儿，
// 这期间再点一下，胶囊接着转，不会先打个对勾又转起来。
const MIN_SPIN = 900;   // 最少转这么久
const QUIET = 600;      // 全部回来后再等这么久才打对勾
const CHECK_HOLD = 1000;
const FADE = 400;

type Phase = 'hide' | 'spin' | 'ok' | 'fade';

export function SaveBadge() {
    const {pending, fails} = useSaveStatus();
    const {token} = theme.useToken();
    const [phase, setPhase] = useState<Phase>('hide');
    const [spinSince, setSpinSince] = useState(0);
    const [open, setOpen] = useState(false);

    // 一个小状态机：每次 pending / phase 变化重排下一步的定时器，旧的定时器在清理时取消
    useEffect(() => {
        if (pending > 0) {
            if (phase !== 'spin') {
                setSpinSince(Date.now());
                setPhase('spin');
            }
            return;
        }
        if (fails.length) {
            if (phase !== 'hide') setPhase('hide');
            return;
        }
        let next: Phase, delay: number;
        if (phase === 'spin') {
            next = 'ok';
            delay = Math.max(QUIET, MIN_SPIN - (Date.now() - spinSince));
        } else if (phase === 'ok') {
            next = 'fade';
            delay = CHECK_HOLD;
        } else if (phase === 'fade') {
            next = 'hide';
            delay = FADE;
        } else {
            return;
        }
        const t = window.setTimeout(() => setPhase(next), delay);
        return () => window.clearTimeout(t);
    }, [pending, phase, fails.length, spinSince]);

    useEffect(() => {
        if (!fails.length) setOpen(false);
    }, [fails.length]);

    const showErr = fails.length > 0 && pending === 0;
    const visible = showErr || phase === 'spin' || phase === 'ok';
    const cls = ['todone-save', visible ? 'show' : '', phase === 'fade' && !showErr ? 'fade' : '', showErr ? 'err' : '', phase === 'ok' && !showErr ? 'ok' : '']
        .filter(Boolean).join(' ');
    const style = {
        '--ts-bg': token.colorBgElevated,
        '--ts-border': token.colorBorderSecondary,
        '--ts-text': token.colorTextSecondary,
        '--ts-ok': token.colorSuccess,
        '--ts-err': token.colorError,
        '--ts-err-bg': token.colorErrorBg,
        '--ts-err-border': token.colorErrorBorder,
    } as React.CSSProperties;

    const onClick = () => {
        if (!showErr) return;
        if (open) clearFails();
        else setOpen(true);
    };

    return <div className={cls} style={style} onClick={onClick} role={showErr ? 'button' : 'status'}
                aria-label={showErr ? '有改动没存上' : phase === 'spin' ? '保存中' : undefined}>
        {showErr
            ? <>
                <ErrIcon/>
                {open && <span className="todone-save-text">失败已撤回：{fails.join('、')}</span>}
            </>
            : phase === 'spin' ? <SpinIcon/> : <CheckIcon/>}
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

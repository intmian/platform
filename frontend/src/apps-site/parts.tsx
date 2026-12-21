import {ReactNode, useEffect, useRef, useState} from "react";
import {Media} from "./data";

// 手机外框：截图或录屏放在里面，顶部画一个灵动岛
export function Phone({media, className = ""}: {media: Media; className?: string}) {
    return <div className={`phone ${className}`}>
        <div className="phone__screen">
            {media.kind === "video"
                ? <AutoVideo src={media.src} poster={media.poster}/>
                : <img src={media.src} alt="" loading="lazy" decoding="async"/>}
        </div>
        <div className="phone__island"/>
    </div>;
}

// 静音循环播放，只在滚进屏幕时播放，滚出去就暂停（省电，也让每次看到时从动作中段接上）
export function AutoVideo({src, poster}: {src: string; poster?: string}) {
    const ref = useRef<HTMLVideoElement>(null);
    useEffect(() => {
        const v = ref.current;
        if (!v) return;
        const io = new IntersectionObserver(([e]) => {
            if (e.isIntersecting) v.play().catch(() => undefined);
            else v.pause();
        }, {threshold: 0.35});
        io.observe(v);
        return () => io.disconnect();
    }, []);
    return <video ref={ref} src={src} poster={poster} muted loop playsInline preload="metadata"/>;
}

// 滚动到可见时淡入上浮。用一个共享的 IntersectionObserver 给 .reveal 元素加 is-in
export function useReveal() {
    useEffect(() => {
        const els = Array.from(document.querySelectorAll(".reveal"));
        if (!("IntersectionObserver" in window)) {
            els.forEach((el) => el.classList.add("is-in"));
            return;
        }
        const io = new IntersectionObserver((entries) => {
            for (const e of entries) {
                if (e.isIntersecting) {
                    e.target.classList.add("is-in");
                    io.unobserve(e.target);
                }
            }
        }, {threshold: 0.15, rootMargin: "0px 0px -40px 0px"});
        els.forEach((el) => io.observe(el));
        return () => io.disconnect();
    }, []);
}

// 名字旁边的状态小标（Beta、开发中）
export function StatusBadge({text}: {text: string}) {
    return <span className="badge">{text}</span>;
}

// 宣传片：有声音，不自动播。先显示封面和大播放键，点了才加载并带声音播放，之后用系统自带的控制条
export function PromoPlayer({src, poster}: {src: string; poster: string}) {
    const ref = useRef<HTMLVideoElement>(null);
    const [started, setStarted] = useState(false);
    const start = () => {
        setStarted(true);
        ref.current?.play().catch(() => undefined);
    };
    return <div className="promo__player">
        <video ref={ref} src={src} poster={poster} controls={started} playsInline preload="none"/>
        {!started && <button className="promo__start" onClick={start} aria-label="播放宣传片">
            <span>▶</span>
        </button>}
    </div>;
}

// 标语按逗号分段，每段内部不折行，避免“一 / 寸寸揭开”这种断法
export function Tagline({text}: {text: string}) {
    const parts = text.split(/(?<=，)/);
    if (parts.length < 2) return <>{text}</>;
    return <>{parts.map((p) => <span key={p} className="nowrap">{p}</span>)}</>;
}

export function SiteFooter({children}: {children?: ReactNode}) {
    return <footer className="site-footer">
        {children}
        <div className="site-footer__line">
            <a href="/apps/">全部 App</a>
            <span>© {new Date().getFullYear()}</span>
        </div>
    </footer>;
}

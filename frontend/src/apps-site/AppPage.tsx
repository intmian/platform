import {useRef} from "react";
import {ALL_APPS, ShowcaseApp} from "./data";
import {Phone, SiteFooter, Tagline, useReveal} from "./parts";

export function AppPage({app}: {app: ShowcaseApp}) {
    useReveal();
    const others = ALL_APPS.filter((a) => a.slug !== app.slug);

    return <div className={`site site--${app.theme}`}>
        <div className="site__bg" aria-hidden/>

        <header className="topbar">
            <a className="topbar__brand" href={`/apps/${app.slug}/`}>
                <img src={app.icon} alt=""/>
                <span>{app.name}</span>
            </a>
            <nav className="topbar__nav">
                <a href="#features">功能</a>
                {app.privacyPath && <a href={app.privacyPath}>隐私</a>}
                <a href="/apps/">全部 App</a>
            </nav>
        </header>

        <section className="hero">
            <div className="hero__text">
                <img className="hero__icon" src={app.icon} alt={app.name}/>
                <p className="hero__name">{app.name}</p>
                <h1 className="hero__tagline"><Tagline text={app.tagline}/></h1>
                <p className="hero__intro">{app.intro}</p>
                <ul className="hero__meta">
                    {app.meta.map((m) => <li key={m}>{m}</li>)}
                </ul>
            </div>
            <div className="hero__visual">
                <div className="hero__glow" aria-hidden/>
                <Phone media={app.heroVideo} className="phone--hero"/>
            </div>
        </section>

        <section className="highlights">
            {app.highlights.map((h, i) => (
                <article key={h.title} className={`hl reveal ${i % 2 ? "hl--flip" : ""}`}>
                    <div className="hl__media"><Phone media={h.media}/></div>
                    <div className="hl__text">
                        <span className="hl__num">{String(i + 1).padStart(2, "0")}</span>
                        <h2>{h.title}</h2>
                        <p>{h.text}</p>
                    </div>
                </article>
            ))}
        </section>

        {app.film && <section className="film reveal">
            <div className="film__text">
                <h2>{app.film.title}</h2>
                <p>{app.film.text}</p>
            </div>
            <Phone media={app.film.media} className="phone--film"/>
        </section>}

        <Gallery app={app}/>

        <section className="features" id="features">
            <h2 className="section-title reveal">更多功能</h2>
            <div className="features__grid">
                {app.features.map((f) => (
                    <div key={f.title} className="feature reveal">
                        <h3>{f.title}</h3>
                        <p>{f.text}</p>
                    </div>
                ))}
            </div>
        </section>

        <SiteFooter>
            {others.map((o) => (
                <a key={o.slug} className={`next-app next-app--${o.theme}`} href={`/apps/${o.slug}/`}>
                    <img src={o.icon} alt=""/>
                    <div>
                        <span className="next-app__label">也看看</span>
                        <strong>{o.name}</strong>
                        <span className="next-app__tagline">{o.tagline}</span>
                    </div>
                    <span className="next-app__arrow">→</span>
                </a>
            ))}
            {app.privacyPath && <p className="site-footer__links">
                <a href={app.privacyPath}>{app.name} 隐私政策</a>
            </p>}
        </SiteFooter>
    </div>;
}

// 横向滑动的截图条。手机上手指滑，电脑上用两侧按钮翻
function Gallery({app}: {app: ShowcaseApp}) {
    const strip = useRef<HTMLDivElement>(null);
    const scroll = (dir: number) => {
        const el = strip.current;
        if (el) el.scrollBy({left: dir * el.clientWidth * 0.8, behavior: "smooth"});
    };
    return <section className="gallery">
        <div className="gallery__head reveal">
            <h2 className="section-title">更多截图</h2>
            <div className="gallery__btns">
                <button onClick={() => scroll(-1)} aria-label="上一组">←</button>
                <button onClick={() => scroll(1)} aria-label="下一组">→</button>
            </div>
        </div>
        <div className="gallery__strip" ref={strip}>
            {app.shots.map((s) => (
                <figure key={s.src} className="shot">
                    <Phone media={{kind: "image", src: s.src}}/>
                    <figcaption>
                        <strong>{s.title}</strong>
                        <span>{s.text}</span>
                    </figcaption>
                </figure>
            ))}
        </div>
    </section>;
}

import {useRef} from "react";
import {ALL_APPS, Science, ShowcaseApp} from "./data";
import {Phone, PromoPlayer, SiteFooter, StatusBadge, Tagline, useReveal} from "./parts";

export function AppPage({app}: {app: ShowcaseApp}) {
    useReveal();
    const others = ALL_APPS.filter((a) => a.slug !== app.slug);

    return <div className={`site site--${app.theme}`}>
        <div className="site__bg" aria-hidden/>

        <header className="topbar">
            <a className="topbar__brand" href={`/${app.slug}/`}>
                <img src={app.icon} alt=""/>
                <span>{app.name}</span>
                <StatusBadge text={app.status}/>
            </a>
            <nav className="topbar__nav">
                <a href="#features">功能</a>
                {app.privacyPath && <a href={app.privacyPath}>隐私</a>}
                <a href="/">全部 App</a>
            </nav>
        </header>

        <section className="hero">
            <div className="hero__text">
                <img className="hero__icon" src={app.icon} alt={app.name}/>
                <p className="hero__name">{app.name}<StatusBadge text={app.status}/></p>
                <h1 className="hero__tagline"><Tagline text={app.tagline}/></h1>
                <p className="hero__intro">{app.intro}</p>
                <div className="hero__actions">
                    {app.beta && <a className="hero__beta" href={app.beta.url} target="_blank" rel="noreferrer">参加测试</a>}
                    {app.promo && <a className="hero__promo" href="#promo">
                        <span className="hero__promo-play">▶</span>看宣传片<span className="hero__promo-len">{app.promo.length}</span>
                    </a>}
                </div>
                {app.beta && <div className="hero__qr">
                    <img src={app.beta.qr} alt="TestFlight 二维码"/>
                    <span>iPhone 相机扫一扫<br/>用 TestFlight 安装</span>
                </div>}
                <ul className="hero__meta">
                    {app.meta.map((m) => <li key={m}>{m}</li>)}
                </ul>
            </div>
            <div className="hero__visual">
                <div className="hero__glow" aria-hidden/>
                <Phone media={app.heroVideo} className="phone--hero"/>
            </div>
        </section>

        {app.promo && <section className="promo reveal" id="promo">
            <h2 className="section-title">宣传片</h2>
            <PromoPlayer src={app.promo.src} poster={app.promo.poster}/>
        </section>}

        {app.science && <ScienceSection science={app.science}/>}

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
                <a key={o.slug} className={`next-app next-app--${o.theme}`} href={`/${o.slug}/`}>
                    <img src={o.icon} alt=""/>
                    <div>
                        <span className="next-app__label">也看看</span>
                        <strong>{o.name}<StatusBadge text={o.status}/></strong>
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

// 睡眠的两个指标：并排两张卡，各自讲回答什么、刻度怎么读、依据什么研究
function ScienceSection({science}: {science: Science}) {
    return <section className="science">
        <div className="science__head reveal">
            <h2 className="section-title">{science.title}</h2>
            <p className="science__intro">{science.intro}</p>
        </div>
        <div className="science__grid">
            {science.metrics.map((m, i) => (
                <div key={m.name} className={`metric metric--${i} reveal`}>
                    <span className="metric__kind">{m.kind}</span>
                    <h3>{m.name}</h3>
                    <p className="metric__q">{m.question}</p>
                    <ol className="metric__scale">
                        {m.scale.map((row) => (
                            <li key={row.value}><strong>{row.value}</strong><span>{row.label}</span></li>
                        ))}
                    </ol>
                    <p className="metric__basis">{m.basis}</p>
                </div>
            ))}
        </div>
        <div className="science__stats reveal">
            {science.stats.map((st) => (
                <div key={st.label}><strong>{st.value}</strong><span>{st.label}</span></div>
            ))}
        </div>
        <p className="science__refs reveal">依据：{science.refs.join(" · ")}</p>
    </section>;
}

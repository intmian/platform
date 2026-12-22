import {ALL_APPS} from "./data";
import {Phone, SiteFooter, StatusBadge, Tagline} from "./parts";

// 展示站首页：每个 App 一张大卡片，卡片用各自的配色
const CARD_SHOT: Record<string, string> = {
    codemap: "/codemap/media/02-reveal.jpg",
    codesleep: "/codesleep/media/09-home-dark.jpg",
};

export function Home() {
    return <div className="site site--home">
        <header className="home-hero">
            <h1>intmian</h1>
            <p className="home-hero__bio">我叫 mian，在字节跳动写游戏服务器。<br/>业余也做独立开发，欢迎来试试我的作品。</p>
        </header>

        <div className="home-cards">
            {ALL_APPS.map((a, i) => (
                <a key={a.slug} className={`home-card home-card--${a.theme} rise`} style={{animationDelay: `${i * 120}ms`}}
                   href={`/${a.slug}/`}>
                    <div className="home-card__text">
                        <img className="home-card__icon" src={a.icon} alt=""/>
                        <h2>{a.name}<StatusBadge text={a.status}/></h2>
                        <p className="home-card__tagline"><Tagline text={a.tagline}/></p>
                        <p className="home-card__intro">{a.intro}</p>
                        <span className="home-card__cta">进去看看 →</span>
                    </div>
                    <div className="home-card__phone">
                        <Phone media={{kind: "image", src: CARD_SHOT[a.slug]}}/>
                    </div>
                </a>
            ))}
        </div>

        <SiteFooter/>
    </div>;
}

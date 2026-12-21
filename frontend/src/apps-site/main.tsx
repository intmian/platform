import {mountShowcase} from "./mount";
import {ShowcasePage, showcasePageFromPath} from "./route";

// 对外展示站的正常入口：不经过外壳、不需要登录、不注册 Service Worker。
// 每个页面是一个独立的 HTML（frontend/apps/**/index.html），<body data-page> 指明渲染哪一页，
// 这样分享卡片、标签页标题和图标都是 App 自己的，也不用加载平台的主包。
// 服务器没按目录找到这些 HTML、落回平台 index.html 时，由平台入口 src/main.tsx 兜底渲染。
const page = (document.body.dataset.page as ShowcasePage | undefined) ?? showcasePageFromPath(location.pathname) ?? "home";
mountShowcase(page);

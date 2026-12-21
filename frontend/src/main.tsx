import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import {SHOWCASE_TITLES, showcasePageFromPath} from "./apps-site/route";
import "./index.css";

// /apps/ 是对外展示站，正常由 apps/**/index.html 直接打开。
// 万一服务器把它落回了平台的 index.html（地址末尾少了斜杠、或没按目录找 index.html），
// 这里直接渲染展示页：不走外壳、不要登录、不注册 Service Worker。
const showcase = showcasePageFromPath(window.location.pathname);

if (showcase) {
    document.title = SHOWCASE_TITLES[showcase];
    import("./apps-site/mount").then((m) => m.mountShowcase(showcase));
} else {
    ReactDOM.createRoot(document.getElementById("root")!).render(
        <React.StrictMode>
            <App/>
        </React.StrictMode>,
    );

    // 只在正式环境注册 Service Worker，本地开发不缓存
    if (import.meta.env.PROD && "serviceWorker" in navigator) {
        window.addEventListener("load", () => {
            navigator.serviceWorker.register("/sw.js").catch(() => undefined);
        });
    }
}

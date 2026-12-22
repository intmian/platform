import React from "react";
import ReactDOM from "react-dom/client";
import {Home} from "./Home";
import {AppPage} from "./AppPage";
import {CodemapPrivacy} from "./CodemapPrivacy";
import {CODEMAP, CODESLEEP} from "./data";
import "./site.css";

// 对外展示站，和平台完全独立：自己的 Vite 配置、自己的打包产物、自己的域名。
// 每个页面是一个 HTML（showcase/**/index.html），用 <body data-page> 指明渲染哪一页。
function pageElement() {
    switch (document.body.dataset.page) {
        case "codemap":
            return <AppPage app={CODEMAP}/>;
        case "codesleep":
            return <AppPage app={CODESLEEP}/>;
        case "codemap-privacy":
            return <CodemapPrivacy/>;
        default:
            return <Home/>;
    }
}

ReactDOM.createRoot(document.getElementById("root")!).render(
    <React.StrictMode>{pageElement()}</React.StrictMode>,
);

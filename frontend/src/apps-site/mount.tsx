import React from "react";
import ReactDOM from "react-dom/client";
import {Home} from "./Home";
import {AppPage} from "./AppPage";
import {CodemapPrivacy} from "./CodemapPrivacy";
import {CODEMAP, CODESLEEP} from "./data";
import {ShowcasePage} from "./route";
import "./site.css";

function pageElement(page: ShowcasePage) {
    switch (page) {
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

export function mountShowcase(page: ShowcasePage) {
    document.body.dataset.page = page; // site.css 按它铺整页底色
    ReactDOM.createRoot(document.getElementById("root")!).render(
        <React.StrictMode>{pageElement(page)}</React.StrictMode>,
    );
}

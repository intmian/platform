// 展示站的页面识别。故意不引任何组件，平台入口 main.tsx 也会引它来判断要不要走兜底。

export type ShowcasePage = "home" | "codemap" | "codemap-privacy" | "codesleep";

// 和 apps/**/index.html 里的 <title> 保持一致（兜底渲染时用）
export const SHOWCASE_TITLES: Record<ShowcasePage, string> = {
    "home": "我来我见 · 代号：睡眠",
    "codemap": "我来我见 · 记下你走过的每一条街",
    "codemap-privacy": "隐私政策 · 我来我见",
    "codesleep": "代号：睡眠 · 昨晚几分，今晚几点睡",
};

// /apps、/apps/codemap、/apps/codemap/privacy/ …… → 页面；不是展示站的路径返回 null
export function showcasePageFromPath(pathname: string): ShowcasePage | null {
    const m = pathname.match(/^\/apps(?:\/(.*))?$/);
    if (!m) return null;
    const rest = (m[1] || "").replace(/\/+$/, "");
    if (rest === "codemap") return "codemap";
    if (rest === "codemap/privacy") return "codemap-privacy";
    if (rest === "codesleep") return "codesleep";
    return "home";
}

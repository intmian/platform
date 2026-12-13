import {createContext, useContext} from "react";
import type {MediaMark} from "../common/newSendHttp";

// 不可信来源名单：用户在日报页上点来源名标注，存在后端（auto.news.mediaMarks），所有日报都按最新名单显示。
// 匹配规则和后端 backend/services/auto/mods/media_marks.go 的 matchMediaMark 一致，改一边要改另一边：
// match 是域名（含点、没有中文）时按网址域名匹配，子域名也算；否则按来源名包含匹配。

export const MEDIA_LABELS = ["枪媒", "谣媒"] as const;

function hostOf(url: string): string {
    try {
        return new URL(url).hostname.toLowerCase();
    } catch {
        return "";
    }
}

function isDomainMatch(match: string): boolean {
    return match.includes(".") && /^[\x00-\x7f]+$/.test(match);
}

function markMatches(mark: MediaMark, url: string, source: string): boolean {
    const match = mark.match.toLowerCase();
    if (isDomainMatch(match)) {
        const host = hostOf(url);
        return host !== "" && (host === match || host.endsWith("." + match));
    }
    return source !== "" && source.toLowerCase().includes(match);
}

export function matchMediaMark(marks: MediaMark[], url: string, source: string): MediaMark | undefined {
    return marks.find(mark => markMatches(mark, url, source));
}

// 去掉所有能匹配到这条新闻的标注（域名和名字可能各有一条）
export function removeMarksFor(marks: MediaMark[], url: string, source: string): MediaMark[] {
    return marks.filter(mark => !markMatches(mark, url, source));
}

// 这些网站上是各家自媒体混在一起，按域名拉黑会误伤，改按来源名标注
const sharedPlatforms = [
    "163.com", "sohu.com", "qq.com", "toutiao.com", "baidu.com", "zhihu.com", "bilibili.com", "weibo.com", "weibo.cn",
    "sina.com.cn", "sina.cn", "ifeng.com", "dongchedi.com", "yiche.com", "douyin.com", "xiaohongshu.com",
    "eastmoney.com", "google.com", "reddit.com", "x.com", "twitter.com", "youtube.com", "medium.com",
];

// 新标一个来源时用什么去匹配：独立网站用主域名（覆盖它的论坛、子站），大平台上的自媒体用来源名
export function suggestMatch(url: string, source: string): string {
    const host = hostOf(url);
    if (!host) return source.trim();
    const parts = host.split(".");
    // autohome.com.cn 这种二级后缀要取三段
    const secondLevel = ["com", "net", "org", "gov", "edu", "co"];
    const take = parts.length >= 3 && secondLevel.includes(parts[parts.length - 2]) && parts[parts.length - 1].length === 2 ? 3 : 2;
    const domain = parts.slice(-take).join(".");
    if (sharedPlatforms.includes(domain) && source.trim()) return source.trim();
    return domain;
}

// 模型给的标注：新日报是"枪媒""谣媒"，12 月 13 日前的旧日报是"疑似收钱发稿""内宣媒体"这类短语
export function aiLabelOf(caution?: string): string {
    if (!caution) return "";
    if (caution.includes("枪媒") || caution.includes("收钱")) return "枪媒";
    if (caution.includes("谣媒") || caution.includes("内宣")) return "谣媒";
    return caution;
}

// 用 Context 把名单和保存方法传给深处的每条新闻，免得一层层传 props
export interface MediaMarksState {
    marks: MediaMark[];
    canEdit: boolean;
    save: (marks: MediaMark[], done?: string) => void;
}

export const MediaMarksContext = createContext<MediaMarksState>({marks: [], canEdit: false, save: () => undefined});

export function useMediaMarks() {
    return useContext(MediaMarksContext);
}

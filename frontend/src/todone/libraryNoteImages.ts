// Library 备注里的图片：仍然存在备注正文里（Markdown 图片语法），后端和数据结构都不用改。
// 页面上新加的图片统一放在正文最后，和文字隔一个空行，一行一张。

const IMAGE = String.raw`!\[[^\]\n]*\]\([^\s)]+\)`;
const TRAILING_IMAGES = new RegExp(String.raw`(?:^|\n\n)(${IMAGE}(?:\n${IMAGE})*)$`);

export interface NoteParts {
    text: string;
    /** 每一项是完整的 Markdown：![名字](地址) */
    images: string[];
}

/** 编辑用：只拆出末尾那一段图片，文字原样保留（包括末尾刚敲的换行），和 joinNote 互逆。 */
export function splitNote(content: string): NoteParts {
    const match = TRAILING_IMAGES.exec(content);
    if (!match) return {text: content, images: []};
    return {text: content.slice(0, match.index), images: match[1].split("\n")};
}

export function joinNote({text, images}: NoteParts): string {
    if (!images.length) return text;
    return (text ? text + "\n\n" : "") + images.join("\n");
}

/** 展示用：图片写在正文哪里都认（比如用命令行写进来的备注），返回去掉图片的文字和图片地址。 */
export function readNote(content: string): { text: string, urls: string[] } {
    const urls: string[] = [];
    const text = content.replace(new RegExp(IMAGE, "g"), (image) => {
        urls.push(imageUrl(image));
        return "";
    });
    return {text: urls.length ? text.replace(/\n{3,}/g, "\n\n").trim() : text.trim(), urls};
}

export function imageUrl(image: string): string {
    return image.slice(image.lastIndexOf("](") + 2, -1);
}

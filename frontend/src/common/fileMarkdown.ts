import type {FileShow} from "./newSendHttp";

/**
 * 把上传好的文件写成 Markdown：图片是 ![名字](地址)，其他文件是 [名字](地址)。
 * 后端返回的地址里文件名没转义，截图名带空格、括号时 Markdown 会认不出来，这里补上转义。
 */
export function fileToMarkdown(file: FileShow): string {
    const url = encodeURI(file.publishUrl)
        .replace(/[()#?]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase());
    const name = file.name.replace(/[[\]\\\r\n]/g, " ").trim();
    return `${file.isImage ? "!" : ""}[${name}](${url})`;
}

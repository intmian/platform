import {describe, expect, it} from "vitest";
import {joinNote, readNote, splitNote} from "./libraryNoteImages";
import {fileToMarkdown} from "../common/fileMarkdown";

const A = "![a](https://x/a.png)";
const B = "![b](https://x/b.png)";

describe("Library 备注图片", () => {
    it("拆开再拼回去不变，文字末尾的换行不丢", () => {
        for (const text of ["", "\n", "第一行", "第一行\n", "第一行\n\n", "第一行\n\n\n第二行"]) {
            for (const images of [[], [A], [A, B]]) {
                expect(splitNote(joinNote({text, images}))).toEqual({text, images});
            }
        }
    });

    it("展示时正文中间的图片也认，纯文字不受影响", () => {
        expect(readNote(`前面\n${A}\n后面 ${B}`)).toEqual({
            text: "前面\n\n后面", urls: ["https://x/a.png", "https://x/b.png"],
        });
        expect(readNote("只有文字\n[链接](https://x)")).toEqual({text: "只有文字\n[链接](https://x)", urls: []});
    });

    it("文件名带空格和括号也能认出来", () => {
        const md = fileToMarkdown({isImage: true, name: "截屏 [1] (2).png", publishUrl: "https://x/截屏 [1] (2).png"});
        expect(splitNote(md).images).toEqual([md]);
        expect(decodeURIComponent(readNote(md).urls[0])).toBe("https://x/截屏 [1] (2).png");
    });
});

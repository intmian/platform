import {act} from "react";
import {createRoot} from "react-dom/client";
import {afterEach, beforeEach, expect, it, vi} from "vitest";
import {DayView, type ReportData} from "./ReportView";

const daily = [{textDay: "多云", textNight: "晴", tempMin: "2", tempMax: "10"}];
const host = document.createElement("div");
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    root = createRoot(host);
});

afterEach(() => {
    act(() => root.unmount());
    vi.unstubAllGlobals();
});

function render(report: Partial<ReportData>) {
    act(() => root.render(<DayView report={{BbcNews: [], NytNews: [], ...report}}/>));
}

it("AQI 分档覆盖上下界，没数据就隐藏", () => {
    for (const [low, high, label] of [
        [0, 50, "良好"], [51, 100, "中等"], [101, 150, "对敏感人群不健康"],
        [151, 200, "不健康"], [201, 300, "非常不健康"], [301, 500, "危险"],
    ] as const) {
        for (const aqi of [low, high]) {
            render({Weather: {city: "杭州", daily, aqi}});
            expect(host.querySelector(".rp-weather-air")?.textContent).toBe(`AQI ${aqi} ${label}`);
        }
    }
    render({Weather: {city: "杭州", daily}});
    expect(host.textContent).not.toContain("AQI");
});

it("旧日报仍能展开生活指数，不补写新数据来源", () => {
    render({
        Weather: {daily: [{...daily[0], windDirDay: "北风", windScaleDay: "2", humidity: "65"}]},
        WeatherIndex: {
            code: "200", updateTime: "", fxLink: "", refer: {sources: [], license: []},
            daily: [{date: "", type: "3", name: "穿衣指数", level: "2", category: "冷", text: "穿外套"}],
        },
    });
    expect(host.textContent).toContain("北风2级 · 湿度65%");
    act(() => host.querySelector("button")!.click());
    expect(host.textContent).toContain("穿外套");
    expect(host.textContent).not.toContain("Open-Meteo");
    expect(host.textContent).not.toContain("AQI");
});

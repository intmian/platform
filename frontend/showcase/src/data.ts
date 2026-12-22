// 对外展示站的全部文案和素材清单。
// 素材在 public/<slug>/media/，原图和素材说明在各 App 仓库的 assets/cache/promo/（不入库）。

export interface Media {
    kind: "image" | "video";
    src: string;
    poster?: string;
}

export interface Highlight {
    title: string;
    text: string;
    media: Media;
}

export interface Shot {
    src: string;
    title: string;
    text: string;
}

export interface Feature {
    title: string;
    text: string;
}

// 睡眠的“两个指标”区块：每个指标讲清回答什么问题、刻度怎么读、依据哪些研究
export interface ScienceMetric {
    kind: string;      // 状态影响 / 寿命影响
    name: string;
    question: string;
    scale: {value: string; label: string}[];
    basis: string;
}

export interface Science {
    title: string;
    intro: string;
    metrics: ScienceMetric[];
    stats: {value: string; label: string}[];
    refs: string[];
}

export interface ShowcaseApp {
    slug: string;
    name: string;          // 对外全称
    shortName: string;     // 简称
    status: string;        // 名字旁边的状态标记（Beta、开发中）
    theme: "parchment" | "night";
    icon: string;
    tagline: string;       // 主标语
    intro: string;         // 副标题
    meta: string[];        // 平台、系统要求这类一行小字
    heroVideo: Media;
    promo?: {src: string; poster: string; length: string};  // 带声音的宣传片，点了才播
    beta?: {url: string; qr: string};  // TestFlight 公开链接和对应的二维码（换链接时两个一起换）
    science?: Science;
    highlights: Highlight[];
    film?: {title: string; text: string; media: Media};
    shots: Shot[];
    features: Feature[];
    privacyPath?: string;
}

const cm = (f: string) => `/codemap/media/${f}`;
const cs = (f: string) => `/codesleep/media/${f}`;

export const CODEMAP: ShowcaseApp = {
    slug: "codemap",
    name: "我来我见",
    shortName: "我来我见",
    status: "Beta",
    theme: "parchment",
    icon: cm("icon-512.png"),
    tagline: "记下你走过的每一条街",
    intro: "出门时开着它，手机放口袋里就行。回到家打开地图，今天走过的街已经从古地图下面露出来了。",
    meta: ["iPhone", "iOS 17 及以上", "简体中文"],
    heroVideo: {kind: "video", src: cm("video-1.mp4"), poster: cm("video-1-poster.jpg")},
    // 宣传片在 code_map/tools/promo-video，这里放的是 out/微信版（720p）
    promo: {src: cm("promo.mp4"), poster: cm("promo-poster.jpg"), length: "2:26"},
    beta: {url: "https://testflight.apple.com/join/FajRyWWj", qr: cm("testflight-qr.svg")},
    highlights: [
        {
            title: "走过就揭开",
            text: "没去过的地方是一张手绘古地图。走过一条街，这条街就露出来，街名、河流、寺院都看得清，不用打卡。",
            media: {kind: "image", src: cm("02-reveal.jpg")},
        },
        {
            title: "一个区一个区点亮",
            text: "每个区按到访、点亮、熟悉、走遍分四档，并列出你到过哪些地标、走了多大面积。",
            media: {kind: "image", src: cm("03-lit.jpg")},
        },
        {
            title: "走遍一个区",
            text: "四档里的最后一档。走到时，这个区的轮廓铺上金箔，盖一枚“走遍”章。",
            media: {kind: "video", src: cm("video-2.mp4"), poster: cm("04-progress.jpg")},
        },
        {
            title: "四百多个成就",
            text: "第一次出远门、走遍家门口的区、节日去了对的地方，还有一些撞上了才知道的彩蛋。有的要攒好几年。",
            media: {kind: "image", src: cm("05-achievements.jpg")},
        },
        {
            title: "游记和路线回放",
            text: "游记按天用不同颜色画出路线，沿路的标记带着你写的字和照片。点播放，整趟路线会在地图上从头画一遍。",
            media: {kind: "image", src: cm("06-journal.jpg")},
        },
        {
            title: "足迹只存在你手机里",
            text: "不用注册账号，也没有开发者的服务器。要备份，就存到你自己的 iCloud 或你自己配置的云存储。",
            media: {kind: "image", src: cm("07-me.jpg")},
        },
    ],
    shots: [
        {src: cm("01-map.jpg"), title: "东亚全景", text: "从杭州到成都的一路足迹。"},
        {src: cm("02-reveal.jpg"), title: "京都", text: "三天步行揭开的街道和寺院。"},
        {src: cm("03-lit.jpg"), title: "杭州", text: "选中的滨江区已经走遍 97%。"},
        {src: cm("04-progress.jpg"), title: "区详情", text: "地标、走过的面积和在这里的日子。"},
        {src: cm("05-achievements.jpg"), title: "成就", text: "最近拿到的和快拿到的。"},
        {src: cm("06-journal.jpg"), title: "游记", text: "“京都赏秋”三天的路线。"},
        {src: cm("07-me.jpg"), title: "我的", text: "等级、去过的地方和这个月的日历。"},
        {src: cm("08-dark.jpg"), title: "深色模式", text: "古地图也有深色版。"},
    ],
    features: [
        {title: "后台自动记录", text: "在后台自动记，走动时记录，停下来就暂停省电。"},
        {title: "羊皮纸古地图", text: "没去过的地方是一张手绘古地图，揭开的地方露出清晰的街道。"},
        {title: "地标与探索度", text: "每个区列出知名地标，到过几处、走了多大面积都算给你看。"},
        {title: "四档进度", text: "到访、点亮、熟悉、走遍，越往后越难，走遍后铺金盖章。"},
        {title: "足迹册", text: "按国家、省、市、区县逐级翻看去过的地方，坐船穿过的海域也算。"},
        {title: "日历与每一天", text: "翻到哪一天，就看到那天走过的完整路线、点亮了什么、拍了什么。"},
        {title: "路线回放", text: "选一段日子按下播放，路线照着当时的节奏从头画出来。"},
        {title: "长按看来过几天", text: "在地图上按住一个地方，马上告诉你来过几天、是哪几天。"},
        {title: "地点标记", text: "在走过的地方写几句话、配最多 9 张照片，放进当天的游记。"},
        {title: "擦掉不想留的路线", text: "用画笔、圈选或选一段时间擦掉某段路线，擦错了随时撤销。"},
    ],
    privacyPath: "/codemap/privacy/",
};

export const CODESLEEP: ShowcaseApp = {
    slug: "codesleep",
    name: "代号：睡眠",
    shortName: "睡眠",
    status: "开发中",
    theme: "night",
    icon: cs("icon-512.png"),
    tagline: "昨晚几分，今晚几点睡",
    intro: "戴着 Apple Watch 睡一觉，早上打开就知道昨晚几分、哪里没睡好、今晚该几点睡。",
    meta: ["iPhone + Apple Watch", "iOS 26 及以上", "简体中文"],
    heroVideo: {kind: "video", src: cs("video-2.mp4"), poster: cs("09-home-dark.jpg")},
    // 数字和出处都来自 code_sleep 的 docs/产品与算法方案.md、docs/研究/README.md，算法改了要同步
    science: {
        title: "疲劳值和睡眠债",
        intro: "少睡的代价有两笔：一笔记在今天的状态上，一笔记在长期的寿命上。代号：睡眠用两个数分开算，模型和分档都来自已发表的睡眠研究。",
        metrics: [
            {
                kind: "状态影响",
                name: "疲劳值",
                question: "今天的反应和警觉还剩多少。",
                scale: [
                    {value: "0%", label: "规律睡够"},
                    {value: "50%", label: "约等于血液酒精 0.05%"},
                    {value: "80%", label: "约等于醉驾线 0.08%"},
                    {value: "100%", label: "熬一个通宵后的第二天"},
                ],
                basis: "用 McCauley 等 2013 年发表在《Sleep》上的睡眠压力模型，1,495 个实验室数据点标定，376 个独立数据点验证。昨晚睡了多久、作息乱没乱、前几晚欠下的，各添了多少疲劳都单独算出来。",
            },
            {
                kind: "寿命影响",
                name: "睡眠债",
                question: "近两周一共欠了多少觉，长期这样睡对寿命意味着什么。",
                scale: [
                    {value: "3.5 小时内", label: "收支平衡，和平均睡够分不开"},
                    {value: "欠 14 小时", label: "每晚少睡 1 小时，全因死亡风险高约 6%"},
                    {value: "欠 28 小时", label: "每晚少睡 2 小时，手环研究里 5 小时比 7 小时风险高 29%"},
                ],
                basis: "分档按大样本死亡率研究：UK Biobank 8.8 万人戴手环、跟踪 6.8 年，以及前瞻队列的剂量反应荟萃分析。周末补觉算数：4.4 万人跟踪 13 年，平时少睡、周末补够的人，死亡率和一直睡够的人没有差别，所以多睡的晚上会帮你还债。",
            },
        ],
        stats: [
            {value: "1,495", label: "标定疲劳模型的实验数据点"},
            {value: "8.8 万人", label: "UK Biobank 手环研究，跟踪 6.8 年"},
            {value: "365 晚", label: "一整年真实记录校验分档"},
        ],
        refs: [
            "McCauley et al. 2013, Sleep",
            "Van Dongen et al. 2003, Sleep",
            "Saint-Maurice et al. 2024, Sleep",
            "Yin et al. 2017, J Am Heart Assoc",
            "Åkerstedt et al. 2019, J Sleep Res",
            "Dawson & Reid 1997, Nature",
        ],
    },
    highlights: [
        {
            title: "每晚一个分数",
            text: "满分 100，参照苹果睡眠评分和 UK Biobank 的研究定权重，按时长、规律、时间点、连续、结构分项打分，点开能看到每一项扣了几分。",
            media: {kind: "image", src: cs("02-score-breakdown.jpg")},
        },
        {
            title: "自动找出睡不好的原因",
            text: "睡得不够、夜醒多、深睡少、入睡比平时晚、周末作息往后推……二十多项自动检查，每条都写了原因和建议。",
            media: {kind: "image", src: cs("01-home.jpg")},
        },
        {
            title: "今晚几点睡",
            text: "按你平时几点醒、最近欠了多少觉，算出今晚最晚几点上床，以及照做的话明早疲劳能降多少。",
            media: {kind: "image", src: cs("04-payback-plan.jpg")},
        },
        {
            title: "睡眠体征",
            text: "睡眠心率、心率变异性、呼吸频率、血氧、手腕温度都和你自己平时的水平比，几项同时偏离时首页会提醒你。",
            media: {kind: "image", src: cs("06-health-alerts.jpg")},
        },
    ],
    film: {
        title: "评分、疲劳和还债规划",
        text: "点开评分看各项得分，再看疲劳值。往下是还债规划：选每晚多睡 15 分钟或 30 分钟，曲线会算出第几晚还清。",
        media: {kind: "video", src: cs("video-1.mp4"), poster: cs("video-1-poster.jpg")},
    },
    shots: [
        {src: cs("01-home.jpg"), title: "首页", text: "评分、疲劳值、睡眠债和今晚几点前睡。"},
        {src: cs("02-score-breakdown.jpg"), title: "评分详情", text: "每一项的实际数值和扣了几分。"},
        {src: cs("03-fatigue-and-debt.jpg"), title: "疲劳值", text: "疲劳、睡眠债和这一周的曲线。"},
        {src: cs("04-payback-plan.jpg"), title: "还债规划", text: "每晚多睡 30 分钟，12 晚后还清。"},
        {src: cs("05-sleep-stages.jpg"), title: "睡眠阶段", text: "深睡、核心、快速眼动和清醒各在几点。"},
        {src: cs("06-health-alerts.jpg"), title: "体征提醒", text: "几项体征同时偏离平时，首页提醒你。"},
        {src: cs("07-trends.jpg"), title: "趋势", text: "最近 7 晚多睡了 25 分钟，评分高了 4 分。"},
        {src: cs("08-calendar.jpg"), title: "评分月历", text: "每晚的分数按颜色标在日历上。"},
        {src: cs("09-home-dark.jpg"), title: "深色模式", text: "睡前看也不刺眼。"},
    ],
    features: [
        {title: "睡眠阶段图", text: "按住拖动，看每一段是深睡、核心、快速眼动还是清醒。"},
        {title: "一周评分条", text: "首页顶部七个小环，对应这一周的七晚。"},
        {title: "评分月历", text: "每晚的分数按颜色标在日历上，哪段时间在硬撑，看颜色就知道。"},
        {title: "疲劳构成", text: "昨晚睡多久、作息乱没乱、前几晚欠下的，各添了多少疲劳。"},
        {title: "还债规划", text: "选每晚按目标睡，或多睡 15、30 分钟，看第几晚能还清。"},
        {title: "趋势对比", text: "最近 7、30、90 天和之前比，多睡了还是少睡了。"},
        {title: "作息规律", text: "规律指数、入睡时间的波动、周末推迟了多少。"},
        {title: "每日早报", text: "每天定时一条：昨晚几分、睡了多久、今天多累、今晚几点前睡。"},
        {title: "睡前提醒", text: "按每晚建议的上床时间提前提醒，周末可以不打扰。"},
        {title: "导出表格", text: "每晚的评分、时长、疲劳值、睡眠债导出成表格。"},
    ],
};

export const ALL_APPS = [CODEMAP, CODESLEEP];

package mods

import (
	"encoding/json"
	"errors"
	"fmt"
	"strings"
)

type digestChat interface {
	Chat(prompt string) (string, error)
}

const dayDigestFailureSummary = "今日摘要生成失败，原始日报已保存，请打开完整日报查看。"

type dayDigestPromptInput struct {
	Weather *digestPromptWeather `json:"weather,omitempty"`
	BBC     []digestPromptNews   `json:"bbc"`
	NYT     []digestPromptNews   `json:"nyt"`
}

type digestPromptWeather struct {
	weatherDay
	Date  string         `json:"date,omitempty"`
	Hours []weatherHour  `json:"hours,omitempty"`
	Trend []weatherTrend `json:"trend,omitempty"`
}

type digestPromptNews struct {
	Ref         string `json:"ref"`
	Title       string `json:"title"`
	Description string `json:"description,omitempty"`
}

// dayDigestAIOutput 是让 AI 返回的最小结构，解析后再展开成 DayDigest。
// 概要只有一份，推送和页面共用；天气行由代码填，天气建议和新闻共用一次调用。
type dayDigestAIOutput struct {
	Overview    string            `json:"overview"`
	WeatherTips json.RawMessage   `json:"weatherTips"`
	News        []dayDigestAINews `json:"news"`
}

type dayDigestAINews struct {
	Title   string   `json:"title"`
	Summary string   `json:"summary"`
	Refs    []string `json:"refs"`
}

func buildDayDigestPromptInput(report *DayReport) dayDigestPromptInput {
	input := dayDigestPromptInput{}
	if report == nil {
		return input
	}

	if len(report.Weather.Daily) > 0 {
		w := report.Weather
		input.Weather = &digestPromptWeather{weatherDay: w.Daily[0], Date: w.date, Hours: w.hours, Trend: w.trend}
	}

	input.BBC = make([]digestPromptNews, 0, len(report.BbcNews))
	for i, item := range report.BbcNews {
		input.BBC = append(input.BBC, digestPromptNews{
			Ref:         fmt.Sprintf("bbc:%d", i),
			Title:       item.Title,
			Description: item.Description,
		})
	}

	input.NYT = make([]digestPromptNews, 0, len(report.NytNews))
	for i, item := range report.NytNews {
		input.NYT = append(input.NYT, digestPromptNews{
			Ref:         fmt.Sprintf("nyt:%d", i),
			Title:       item.Title,
			Description: item.Description,
		})
	}

	return input
}

func buildDayDigestWeatherLine(report *DayReport) string {
	if report == nil || len(report.Weather.Daily) == 0 {
		return ""
	}

	weather := report.Weather.Daily[0]
	textDay := strings.TrimSpace(weather.TextDay)
	if report.Weather.City != "" && weather.TextNight != "" && weather.TextNight != textDay && textDay != "" {
		textDay += "转" + weather.TextNight
	}
	tempMin := strings.TrimSpace(weather.TempMin)
	tempMax := strings.TrimSpace(weather.TempMax)
	if textDay == "" && tempMin == "" && tempMax == "" {
		return ""
	}
	if textDay != "" && tempMin != "" && tempMax != "" {
		if report.Weather.City != "" {
			return fmt.Sprintf("%s · %s，%s～%s℃", report.Weather.City, textDay, tempMin, tempMax)
		}
		return fmt.Sprintf("%s，%s-%s℃", textDay, tempMin, tempMax)
	}
	if textDay != "" {
		return textDay
	}
	if tempMin != "" && tempMax != "" {
		return fmt.Sprintf("%s-%s℃", tempMin, tempMax)
	}
	return ""
}

func buildDayDigestPrompt(input dayDigestPromptInput) string {
	// 紧凑 JSON，省输入 token
	payload, err := json.Marshal(input)
	if err != nil {
		payload = []byte("{}")
	}
	return `你是中文新闻编辑，把下面的外媒新闻整理成给中国读者看的今日要闻，读者在手机上看。

只返回一个 JSON 对象，不要代码块或解释：
{"overview":"string","weatherTips":{"提醒":"","穿衣":"","通勤":"","户外":"","防晒":"","空气":"","趋势":"","空调":""},"news":[{"title":"string","summary":"string","refs":["bbc:0"]}]}

overview（今日概览，放在推送里）：
读者靠这一段扫一眼今天有哪些要紧新闻，感兴趣的再点进日报细看。所以要有筛选：挑出最重要的 5-7 件事，按重要性排，不重要的不写。300-400 字，可以分几段。每件事用一两句讲清楚，必要时补半句背景。用自然的中文来写，读起来轻松一点，不要像翻译稿。不要出现媒体名。最要紧的放最前面：有人员伤亡的、战争和安全相关的、和中国直接相关的优先；评论和分析文章不算要闻。

news（重要新闻，在日报页里显示）：
6-10 条，按重要性排。title 不超过 18 字；summary 60-100 字，补充概览里没有的细节，不要重复概览的句子，同样用自然的中文写。refs 写这条依据的输入 ref（bbc:n 或 nyt:n）。

weatherTips 只根据 weather 写，和新闻分开。没有 weather 就返回空对象。每项一句自然的短话，最多 36 字，写具体时间和有用的建议，不重复标题、标准、来源或免责声明。不要假定年龄、性别、交通方式。
hours 为当天逐小时数据，温度和体感单位为℃，precipPct 是降水概率，humidity 是相对湿度百分比，windKmh 是风速，uv 为紫外线指数，aqi 为美国 AQI。以早上 6 点之后为主，别把凌晨的雨算到白天。数据缺失的项目留空，不要猜。
穿衣考虑体感和温差。通勤比较早晚高峰的雨、雪、风、雾。户外结合天气和空气给出合适时段。防晒按紫外线峰值和时段建议。空气看 AQI 的变化，给出通风或活动建议。趋势用 trend 对比 date 当天、昨天和未来两天的变化。空调结合温湿度给出制冷、制热、除湿或自然通风建议。
提醒用于飞书，只挑最重要的一两件事，优先明显影响出行的天气，限 26 字，不重复天气概况。

不要写"报道称""据称""被描述为"这类交代来源的话。
只有姓的人要写清身份，说明他是做什么的。
不要编造输入里没有的事实。

新闻输入：
` + string(payload)
}

func buildDayDigestRepairPrompt(originalPrompt, response string, validationErr error) string {
	return fmt.Sprintf(`上一轮输出不符合要求，请修复后只返回 JSON 对象，不要代码块或解释。
overview 不能为空；news 至少一条，每条的 refs 只能用原始输入里的 bbc:n 或 nyt:n。

校验错误：
%v

上一轮输出：
%s

原始任务：
%s`, validationErr, response, originalPrompt)
}

func parseAndValidateDayDigest(report *DayReport, raw string) (*DayDigest, error) {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return nil, errors.New("empty digest response")
	}
	raw = trimJSONEnvelope(raw)

	var out dayDigestAIOutput
	if err := json.Unmarshal([]byte(raw), &out); err != nil {
		return nil, errors.Join(errors.New("day digest json unmarshal error"), err)
	}

	return validateDayDigest(report, expandDayDigest(report, out))
}

// 天气建议单独解析，缺项或类型错误不触发新闻摘要重试。
func parseWeatherTips(w reportWeather, raw json.RawMessage) (string, []weatherTip) {
	if len(w.Daily) == 0 {
		return "", nil
	}
	var fields map[string]json.RawMessage
	if json.Unmarshal(raw, &fields) != nil {
		return "", nil
	}
	read := func(key string) string {
		var text string
		if json.Unmarshal(fields[key], &text) != nil {
			return ""
		}
		return strings.TrimSpace(text)
	}
	var hasUV, hasAir bool
	for _, h := range w.hours {
		hasUV = hasUV || h.UV != nil
		hasAir = hasAir || h.AQI != nil
	}
	var tips []weatherTip
	for _, name := range []string{"穿衣", "通勤", "户外", "防晒", "空气", "趋势", "空调"} {
		if (name == "防晒" && !hasUV) || (name == "空气" && !hasAir) || (name == "趋势" && len(w.trend) < 2) {
			continue
		}
		if text := read(name); text != "" {
			tips = append(tips, weatherTip{Name: name, Text: text})
		}
	}
	return read("提醒"), tips
}

// expandDayDigest 把 AI 的最小输出展开成页面和推送用的 DayDigest。
func expandDayDigest(report *DayReport, out dayDigestAIOutput) *DayDigest {
	news := make([]DigestItem, 0, len(out.News))
	for _, item := range out.News {
		news = append(news, DigestItem{Title: item.Title, Summary: item.Summary, SourceRefs: item.Refs})
	}
	news = normalizeDigestItems(report, news)
	overview := normalizeOverviewParagraphs(out.Overview)
	reminder, tips := parseWeatherTips(report.Weather, out.WeatherTips)

	// 推送只放概览和关键词，重要新闻只在完整日报页里看。
	return &DayDigest{
		WeatherTips: tips,
		PushBrief: DailyPushBrief{
			WeatherLine: buildDayDigestWeatherLine(report),
			Outfit:      reminder,
			Overview:    overview,
		},
		Overview:      overview,
		ImportantNews: news,
	}
}

// normalizeOverviewParagraphs 把概览的分段统一成空行分隔：模型有时只用单个换行分段，
// 推送的 markdown 里单个换行不一定会断段，空行才稳定；日报页按换行切段，两种都能显示。
func normalizeOverviewParagraphs(overview string) string {
	lines := strings.Split(overview, "\n")
	paragraphs := make([]string, 0, len(lines))
	for _, line := range lines {
		if line = strings.TrimSpace(line); line != "" {
			paragraphs = append(paragraphs, line)
		}
	}
	return strings.Join(paragraphs, "\n\n")
}

func validateDayDigest(report *DayReport, digest *DayDigest) (*DayDigest, error) {
	normalized := normalizeDayDigest(report, digest)
	if normalized == nil {
		return nil, errors.New("day digest is nil")
	}
	if strings.TrimSpace(normalized.Overview) == "" {
		return nil, errors.New("day digest overview is empty")
	}
	if len(normalized.ImportantNews) == 0 {
		return nil, errors.New("day digest news is empty")
	}
	if err := validatePublicDigestItems(normalized.ImportantNews, "day digest news"); err != nil {
		return nil, err
	}
	if err := validateKeywordBriefs(normalized.KeywordBriefs, "day digest keywordBriefs"); err != nil {
		return nil, err
	}
	return normalized, nil
}

func validatePublicDigestItems(items []DigestItem, field string) error {
	for _, item := range items {
		for _, ref := range item.SourceRefs {
			if isKeywordSourceRef(ref) {
				return fmt.Errorf("%s contains keyword source ref %s", field, ref)
			}
		}
	}
	return nil
}

func validateKeywordBriefs(briefs []KeywordBrief, field string) error {
	for _, brief := range briefs {
		for _, ref := range brief.SourceRefs {
			if !isKeywordSourceRef(ref) {
				return fmt.Errorf("%s contains non-keyword source ref %s", field, ref)
			}
		}
	}
	return nil
}

func isKeywordSourceRef(ref string) bool {
	return strings.HasPrefix(ref, "kw:")
}

func trimJSONEnvelope(raw string) string {
	raw = strings.TrimSpace(raw)
	if strings.HasPrefix(raw, "```") {
		raw = strings.TrimPrefix(raw, "```json")
		raw = strings.TrimPrefix(raw, "```JSON")
		raw = strings.TrimPrefix(raw, "```")
		raw = strings.TrimSuffix(raw, "```")
		raw = strings.TrimSpace(raw)
	}
	start := strings.Index(raw, "{")
	end := strings.LastIndex(raw, "}")
	if start >= 0 && end >= start {
		return raw[start : end+1]
	}
	return raw
}

func generateDayDigest(report *DayReport, chat digestChat) (*DayDigest, error) {
	if report == nil {
		return nil, errors.New("day report is nil")
	}
	if chat == nil {
		return nil, errors.New("digest chat is nil")
	}

	digest, err := generatePublicDayDigest(report, chat)
	if err != nil {
		return nil, err
	}

	// 关键词部分直接来自联网搜索的结果（搜索时模型已经概括过），不再额外调用 AI。
	keywordBriefs := buildKeywordBriefs(report)
	digest.KeywordBriefs = keywordBriefs
	digest.PushBrief.KeywordBriefs = append([]KeywordBrief(nil), keywordBriefs...)

	return validateDayDigest(report, digest)
}

func generatePublicDayDigest(report *DayReport, chat digestChat) (*DayDigest, error) {
	prompt := buildDayDigestPrompt(buildDayDigestPromptInput(report))
	response, err := chat.Chat(prompt)
	if err == nil {
		digest, parseErr := parseAndValidateDayDigest(report, response)
		if parseErr == nil {
			return digest, nil
		}
		err = parseErr
	}

	repairPrompt := buildDayDigestRepairPrompt(prompt, response, err)
	repairedResponse, repairErr := chat.Chat(repairPrompt)
	if repairErr != nil {
		return nil, errors.Join(errors.New("day digest repair chat error"), err, repairErr)
	}
	digest, parseErr := parseAndValidateDayDigest(report, repairedResponse)
	if parseErr != nil {
		return nil, errors.Join(errors.New("day digest repair validation error"), err, parseErr)
	}

	return digest, nil
}

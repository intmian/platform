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

// digestPromptWeather 是给 AI 写穿衣建议用的当天天气，只挑和穿衣有关的字段。
type digestPromptWeather struct {
	TextDay   string `json:"textDay"`
	TextNight string `json:"textNight"`
	TempMin   string `json:"tempMin"`
	TempMax   string `json:"tempMax"`
	Wind      string `json:"wind,omitempty"`
	Humidity  string `json:"humidity,omitempty"`
}

type digestPromptNews struct {
	Ref         string `json:"ref"`
	Title       string `json:"title"`
	Description string `json:"description,omitempty"`
}

// dayDigestAIOutput 是让 AI 返回的最小结构，解析后再展开成 DayDigest。
// 概要只有一份，推送和页面共用；天气行由代码填，穿衣建议由 AI 根据天气写。
type dayDigestAIOutput struct {
	Overview string            `json:"overview"`
	Outfit   string            `json:"outfit"`
	News     []dayDigestAINews `json:"news"`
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
		w := report.Weather.Daily[0]
		weather := &digestPromptWeather{
			TextDay:   w.TextDay,
			TextNight: w.TextNight,
			TempMin:   w.TempMin,
			TempMax:   w.TempMax,
			Humidity:  w.Humidity,
		}
		if w.WindScaleDay != "" {
			weather.Wind = w.WindDirDay + w.WindScaleDay + "级"
		}
		input.Weather = weather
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
	tempMin := strings.TrimSpace(weather.TempMin)
	tempMax := strings.TrimSpace(weather.TempMax)
	if textDay == "" && tempMin == "" && tempMax == "" {
		return ""
	}
	if textDay != "" && tempMin != "" && tempMax != "" {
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
{"overview":"string","outfit":"string","news":[{"title":"string","summary":"string","refs":["bbc:0"]}]}

overview（今日概览，放在推送里）：
读者靠这一段扫一眼今天有哪些要紧新闻，感兴趣的再点进日报细看。所以要有筛选：挑出最重要的 5-7 件事，按重要性排，不重要的不写。300-400 字，可以分几段。每件事用一两句讲清楚，必要时补半句背景。用自然的中文来写，读起来轻松一点，不要像翻译稿。不要出现媒体名。最要紧的放最前面：有人员伤亡的、战争和安全相关的、和中国直接相关的优先；评论和分析文章不算要闻。

news（重要新闻，在日报页里显示）：
6-10 条，按重要性排。title 不超过 18 字；summary 60-100 字，补充概览里没有的细节，不要重复概览的句子，同样用自然的中文写。refs 写这条依据的输入 ref（bbc:n 或 nyt:n）。

outfit：
读者是 28 岁男性，根据 weather 给一句不超过 20 字的穿衣建议，口语化。没有 weather 时返回空字符串。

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

// expandDayDigest 把 AI 的最小输出展开成页面和推送用的 DayDigest。
func expandDayDigest(report *DayReport, out dayDigestAIOutput) *DayDigest {
	news := make([]DigestItem, 0, len(out.News))
	for _, item := range out.News {
		news = append(news, DigestItem{Title: item.Title, Summary: item.Summary, SourceRefs: item.Refs})
	}
	news = normalizeDigestItems(report, news)
	overview := normalizeOverviewParagraphs(out.Overview)

	// 推送只放概览和关键词，重要新闻只在完整日报页里看。
	return &DayDigest{
		PushBrief: DailyPushBrief{
			WeatherLine: buildDayDigestWeatherLine(report),
			Outfit:      strings.TrimSpace(out.Outfit),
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

package mods

import (
	"encoding/json"
	"errors"
	"net/url"
	"strings"

	"github.com/intmian/mian_go_lib/xstorage"
	"github.com/intmian/platform/backend/services/auto/setting"
)

// MediaMark 是读者亲手标注的不可信来源。日报页按它给条目打实心标签，关键词新闻的提示词按它告诉模型哪些来源已被拉黑。
// Match 含点且没有中文时按网址域名匹配（含子域名，如 autohome.com.cn 覆盖 club.autohome.com.cn），否则按来源名包含匹配。
type MediaMark struct {
	Match string `json:"match"`
	Label string `json:"label"` // 枪媒：收钱写黑稿、软文；谣媒：内宣媒体
}

const (
	mediaMarksKey      = "auto.news.mediaMarks"
	MediaMarkPaid      = "枪媒"
	MediaMarkPropagand = "谣媒"
)

// defaultMediaMarks 是还没保存过名单时的初始值，沿用旧版日报写死的那几家。
var defaultMediaMarks = []MediaMark{
	{Match: "autohome.com.cn", Label: MediaMarkPaid},
	{Match: "汽车之家", Label: MediaMarkPaid},
	{Match: "车家号", Label: MediaMarkPaid},
	{Match: "guancha.cn", Label: MediaMarkPropagand},
	{Match: "观察者网", Label: MediaMarkPropagand},
	{Match: "风闻", Label: MediaMarkPropagand},
	{Match: "huanqiu.com", Label: MediaMarkPropagand},
	{Match: "环球网", Label: MediaMarkPropagand},
	{Match: "环球时报", Label: MediaMarkPropagand},
}

// GetMediaMarks 读取名单；读不到时返回初始名单，日报生成不因此失败。
func GetMediaMarks() []MediaMark {
	if setting.GSetting == nil {
		return append([]MediaMark(nil), defaultMediaMarks...)
	}
	unit, err := setting.GSetting.Get(mediaMarksKey)
	if err != nil || unit == nil {
		return append([]MediaMark(nil), defaultMediaMarks...)
	}
	var marks []MediaMark
	if err := json.Unmarshal([]byte(xstorage.ToBase[string](unit)), &marks); err != nil {
		return append([]MediaMark(nil), defaultMediaMarks...)
	}
	return marks
}

// SaveMediaMarks 整份覆盖保存，返回清洗后的名单。
func SaveMediaMarks(marks []MediaMark) ([]MediaMark, error) {
	cleaned, err := normalizeMediaMarks(marks)
	if err != nil {
		return nil, err
	}
	raw, err := json.Marshal(cleaned)
	if err != nil {
		return nil, err
	}
	if err := setting.GSetting.Set(mediaMarksKey, xstorage.ToUnit[string](string(raw), xstorage.ValueTypeString)); err != nil {
		return nil, err
	}
	return cleaned, nil
}

func normalizeMediaMarks(marks []MediaMark) ([]MediaMark, error) {
	cleaned := make([]MediaMark, 0, len(marks))
	seen := map[string]bool{}
	for _, mark := range marks {
		mark.Match = strings.TrimSpace(mark.Match)
		if mark.Match == "" {
			continue
		}
		if mark.Label != MediaMarkPaid && mark.Label != MediaMarkPropagand {
			return nil, errors.New("media mark label must be 枪媒 or 谣媒")
		}
		key := strings.ToLower(mark.Match)
		if seen[key] {
			continue
		}
		seen[key] = true
		cleaned = append(cleaned, mark)
	}
	return cleaned, nil
}

// matchMediaMark 返回命中的标注，没命中为空。前端 report/mediaMarks.ts 用同样的规则，改这里要一起改。
func matchMediaMark(marks []MediaMark, rawURL string, source string) string {
	host := ""
	if parsed, err := url.Parse(strings.TrimSpace(rawURL)); err == nil {
		host = strings.ToLower(parsed.Hostname())
	}
	source = strings.ToLower(source)
	for _, mark := range marks {
		match := strings.ToLower(mark.Match)
		if isDomainMatch(match) {
			if host != "" && (host == match || strings.HasSuffix(host, "."+match)) {
				return mark.Label
			}
			continue
		}
		if source != "" && strings.Contains(source, match) {
			return mark.Label
		}
	}
	return ""
}

func isDomainMatch(match string) bool {
	if !strings.Contains(match, ".") {
		return false
	}
	for _, r := range match {
		if r > 0x7f {
			return false
		}
	}
	return true
}

// markKeywordCandidates 给候选标上名单结果，写进提示词的"名单"一列。
func markKeywordCandidates(candidates []keywordNewsCandidate, marks []MediaMark) {
	for i := range candidates {
		candidates[i].Blocked = matchMediaMark(marks, candidates[i].URL, candidates[i].SiteName)
	}
}

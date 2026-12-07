package share

import (
	"github.com/intmian/mian_go_lib/xstorage"
)

type AIScene string

const (
	AISceneRewrite             AIScene = "rewrite"
	AISceneSummary             AIScene = "summary"
	AISceneTranslate           AIScene = "translate"
	AISceneLibraryReviewDigest AIScene = "library_review_digest"
	AISceneTranscribe          AIScene = "transcribe"
	// AISceneWebSearch 联网搜索，绑定搜索类型的队列。
	AISceneWebSearch AIScene = "web_search"
	// AISceneKeywordNews 日报关键词筛选：从搜索结果里挑新闻并写摘要。
	AISceneKeywordNews AIScene = "keyword_news"
)

func DefaultAIConfigParams() []*xstorage.CfgParam {
	return []*xstorage.CfgParam{
		{
			Key:       AIPlatformConfigStorageKey,
			ValueType: xstorage.ValueTypeString,
			CanUser:   false,
			RealKey:   "ai.config",
			Default:   *xstorage.ToUnit[string]("", xstorage.ValueTypeString),
		},
	}
}

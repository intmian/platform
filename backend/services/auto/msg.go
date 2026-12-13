package auto

import (
	"github.com/intmian/platform/backend/services/auto/mods"
	"github.com/intmian/platform/backend/share"
)

const CmdGetReport share.Cmd = "getReport"

type GetReportReq struct {
	DayString string
}

type GetReportRet struct {
	Suc    bool
	Report mods.DayReport
	// MediaMarks 是当前的不可信来源名单，页面据此打标，旧日报也按最新名单显示。
	MediaMarks []mods.MediaMark
}

const CmdGetWholeReport share.Cmd = "getWholeReport"

type GetWholeReportReq struct {
}

type GetWholeReportRet struct {
	Suc        bool
	Report     mods.WholeReport
	MediaMarks []mods.MediaMark
}

const CmdGetReportList share.Cmd = "getReportList"

type GetReportListReq struct {
}

type GetReportListRet struct {
	Suc  bool
	List []string
}

const CmdGenerateReport share.Cmd = "generateReport"

type GenerateReportReq struct {
}

type GenerateReportRet struct {
	Suc bool
}

// CmdGetSharedReport 是飞书链接免登录查看某一天日报用的，靠按日期签名的 token 鉴权，不看登录态。
const CmdGetSharedReport share.Cmd = "getSharedReport"

type GetSharedReportReq struct {
	DayString string
	Token     string
}

type GetSharedReportRet struct {
	Suc        bool
	Report     mods.DayReport
	MediaMarks []mods.MediaMark
}

// CmdSetMediaMarks 整份覆盖不可信来源名单，需要 auto 权限（只读的 auto.report 不行）。
const CmdSetMediaMarks share.Cmd = "setMediaMarks"

type SetMediaMarksReq struct {
	Marks []mods.MediaMark
}

type SetMediaMarksRet struct {
	Suc   bool
	Marks []mods.MediaMark
}

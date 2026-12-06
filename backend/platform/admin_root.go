package platform

import (
	"github.com/gin-gonic/gin"
)

func (m *webMgr) initAdminRoot(r *gin.Engine) {
	//r.Static("/page", "./frontend")
	// 接入管理员后端
	r.POST("/login", m.login)
	r.POST("/logout", m.logout)
	r.POST("/check", m.check)
	admin := r.Group("/admin", m.checkAdmin)
	admin.POST("/services", m.getServices)
	admin.POST("/service/:name/start", m.startService)
	admin.POST("/service/:name/stop", m.stopService)
	admin.POST("/storage/get", m.plat.stoWebPack.WebGet)
	admin.POST("/storage/set", m.plat.stoWebPack.WebSet)
	admin.POST("/storage/get_all", m.plat.stoWebPack.WebGetAll)
	admin.POST("/log/get", m.getLastLog)
	admin.POST("/system/usage", m.getSystemUsage)
	admin.GET("/system/usage/sse", m.getSystemUsageSSE)
	admin.POST("/bi_log/:table/search", m.searchBiLog)
	// API 令牌：所有登录用户管理自己的令牌（只认 cookie，令牌调不了）
	r.POST("/misc/api-token/list", m.apiTokenList)
	r.POST("/misc/api-token/create", m.apiTokenCreate)
	r.POST("/misc/api-token/update", m.apiTokenUpdate)
	r.POST("/misc/api-token/delete", m.apiTokenDelete)
}

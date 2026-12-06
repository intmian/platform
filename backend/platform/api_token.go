package platform

import (
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"fmt"
	"slices"
	"strings"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/intmian/mian_go_lib/xstorage"
	share3 "github.com/intmian/platform/backend/services/account/share"
	"github.com/intmian/platform/backend/share"
)

// API 令牌：给 CLI / AI 用的长期凭证，请求头 `Authorization: Bearer plt_...`。
// 令牌只是“换一种方式证明我是这个用户”，权限默认跟随账号当前的权限（账号加了权限令牌也跟着有），
// 也可以在令牌上收窄成账号权限的子集。
// 已拍板：原文也存下来，列表里随时能看能复制（个人项目，方便优先）；鉴权查找仍走哈希。
// 令牌不能管理令牌（管理接口只认网页登录的 cookie）。

const (
	apiTokenStoreKey     = "plat.api_tokens"
	apiTokenPrefix       = "plt_"
	apiTokenCtxKey       = "authViaApiToken"
	apiTokenSaveInterval = 5 * 60 // 最后使用时间最多每 5 分钟落盘一次
	apiTokenPermCacheTTL = 30     // 账号权限缓存秒数
	apiTokenValidWindow  = 10 * 60
)

type apiTokenRecord struct {
	ID   string
	Name string
	User string
	Hash string
	// Token 是原文，列表里直接展示；早期只存了哈希的令牌这里为空
	Token string `json:",omitempty"`
	// Hint 是令牌原文的前几位，方便在列表里认出是哪个
	Hint string
	// Permissions 为空表示跟随账号权限；非空时取它和账号权限的交集
	Permissions []string `json:",omitempty"`
	CreatedAt   int64
	ExpireAt    int64 // 0 表示不过期
	LastUsedAt  int64
	LastUsedIP  string
}

type apiTokenView struct {
	ID          string
	Name        string
	Token       string
	Hint        string
	Permissions []string
	CreatedAt   int64
	ExpireAt    int64
	LastUsedAt  int64
	LastUsedIP  string
}

func (r apiTokenRecord) view() apiTokenView {
	return apiTokenView{ID: r.ID, Name: r.Name, Token: r.Token, Hint: r.Hint, Permissions: r.Permissions,
		CreatedAt: r.CreatedAt, ExpireAt: r.ExpireAt, LastUsedAt: r.LastUsedAt, LastUsedIP: r.LastUsedIP}
}

type accountPermCache struct {
	perms  []share.Permission
	exists bool
	at     int64
}

type apiTokenMgr struct {
	mu        sync.Mutex
	loaded    bool
	records   []apiTokenRecord
	lastSaved int64
	dirty     bool
	permCache map[string]accountPermCache
}

func hashApiToken(raw string) string {
	sum := sha256.Sum256([]byte(raw))
	return hex.EncodeToString(sum[:])
}

func newApiTokenRaw() (string, error) {
	b := make([]byte, 32)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	return apiTokenPrefix + base64.RawURLEncoding.EncodeToString(b), nil
}

func newApiTokenID() string {
	b := make([]byte, 8)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}

func (m *webMgr) apiTokenLoadLocked() error {
	t := &m.apiTokens
	if t.loaded {
		return nil
	}
	var records []apiTokenRecord
	err := m.plat.storage.GetFromJson(apiTokenStoreKey, &records)
	if err != nil && !errors.Is(err, xstorage.ErrNoData) {
		return err
	}
	t.records = records
	t.loaded = true
	t.lastSaved = time.Now().Unix()
	return nil
}

func (m *webMgr) apiTokenSaveLocked() error {
	t := &m.apiTokens
	records := t.records
	if records == nil {
		records = []apiTokenRecord{}
	}
	if err := m.plat.storage.SetToJson(apiTokenStoreKey, records); err != nil {
		return err
	}
	t.dirty = false
	t.lastSaved = time.Now().Unix()
	return nil
}

// accountPermissions 返回账号当前所有密码权限的并集，exists=false 表示账号不存在。
func (m *webMgr) accountPermissionsLocked(user string) ([]share.Permission, bool, error) {
	t := &m.apiTokens
	now := time.Now().Unix()
	if c, ok := t.permCache[user]; ok && now-c.at < apiTokenPermCacheTTL {
		return c.perms, c.exists, nil
	}
	ret, err := m.plat.core.sendAndRec(share.FlagAccount, share.MakeMsg(share3.CmdGetAllAccount, share3.GetAllAccountReq{}), share.MakeSysValid())
	if err != nil {
		return nil, false, err
	}
	all, ok := ret.(share3.GetAllAccountRet)
	if !ok {
		return nil, false, errors.New("account ret type error")
	}
	if t.permCache == nil {
		t.permCache = map[string]accountPermCache{}
	}
	for account, tokens := range all.Accounts {
		var perms []share.Permission
		for _, ps := range tokens {
			for _, p := range ps {
				if !slices.Contains(perms, p) {
					perms = append(perms, p)
				}
			}
		}
		t.permCache[account] = accountPermCache{perms: perms, exists: true, at: now}
	}
	c, ok := t.permCache[user]
	if !ok {
		c = accountPermCache{at: now}
		t.permCache[user] = c
	}
	return c.perms, c.exists, nil
}

func effectiveApiTokenPerms(accountPerms []share.Permission, limit []string) []share.Permission {
	if len(limit) == 0 {
		return slices.Clone(accountPerms)
	}
	var out []share.Permission
	for _, p := range accountPerms {
		if slices.Contains(limit, string(p)) {
			out = append(out, p)
		}
	}
	return out
}

func bearerApiToken(c *gin.Context) (string, bool) {
	h := strings.TrimSpace(c.GetHeader("Authorization"))
	if h == "" {
		return "", false
	}
	raw, ok := strings.CutPrefix(h, "Bearer ")
	if !ok {
		return "", false
	}
	raw = strings.TrimSpace(raw)
	return raw, strings.HasPrefix(raw, apiTokenPrefix)
}

func requestIP(c *gin.Context) string {
	// 可能经 cf cdn 转发
	if ip := c.GetHeader("CF-Connecting-IP"); ip != "" {
		return ip
	}
	if ip := c.GetHeader("X-Forwarded-For"); ip != "" {
		return ip
	}
	return c.ClientIP()
}

// apiTokenValid 解析请求头里的 API 令牌。present 表示请求带了令牌（无论是否有效），
// 带了令牌的请求不再回落到 cookie。
func (m *webMgr) apiTokenValid(c *gin.Context) (valid share.Valid, present bool, ok bool) {
	raw, isToken := bearerApiToken(c)
	if !isToken {
		return valid, false, false
	}
	present = true
	hash := hashApiToken(raw)
	now := time.Now().Unix()

	m.apiTokens.mu.Lock()
	defer m.apiTokens.mu.Unlock()
	if err := m.apiTokenLoadLocked(); err != nil {
		m.plat.log.Warning("PLAT", "load api tokens error [%s]", err.Error())
		return valid, present, false
	}
	idx := slices.IndexFunc(m.apiTokens.records, func(r apiTokenRecord) bool { return r.Hash == hash })
	if idx < 0 {
		return valid, present, false
	}
	rec := &m.apiTokens.records[idx]
	if rec.ExpireAt > 0 && rec.ExpireAt < now {
		return valid, present, false
	}
	accountPerms, exists, err := m.accountPermissionsLocked(rec.User)
	if err != nil {
		m.plat.log.Warning("PLAT", "api token get account perms error [%s]", err.Error())
		return valid, present, false
	}
	if !exists {
		return valid, present, false
	}

	ip := requestIP(c)
	if ip != rec.LastUsedIP {
		m.plat.log.Info("PLAT", "api token used usr[%s] token[%s] ip[%s]", rec.User, rec.Name, ip)
	}
	rec.LastUsedAt = now
	rec.LastUsedIP = ip
	m.apiTokens.dirty = true
	if now-m.apiTokens.lastSaved > apiTokenSaveInterval {
		if err := m.apiTokenSaveLocked(); err != nil {
			m.plat.log.Warning("PLAT", "save api tokens error [%s]", err.Error())
		}
	}

	validTime := now + apiTokenValidWindow
	if rec.ExpireAt > 0 && rec.ExpireAt < validTime {
		validTime = rec.ExpireAt
	}
	c.Set(apiTokenCtxKey, true)
	return share.Valid{
		User:        rec.User,
		Permissions: effectiveApiTokenPerms(accountPerms, rec.Permissions),
		ValidTime:   validTime,
	}, present, true
}

// ---- 管理接口：只认网页登录（cookie），挂在 /admin 下 ----

func (m *webMgr) apiTokenCookieUser(c *gin.Context) (string, bool) {
	if _, present := bearerApiToken(c); present || c.GetBool(apiTokenCtxKey) {
		ErrReturn(c, "api token cannot manage api tokens")
		return "", false
	}
	valid := m.getValid(c)
	if valid.User == "" {
		ErrReturn(c, "no permission")
		return "", false
	}
	return valid.User, true
}

func (m *webMgr) apiTokenList(c *gin.Context) {
	user, ok := m.apiTokenCookieUser(c)
	if !ok {
		return
	}
	m.apiTokens.mu.Lock()
	defer m.apiTokens.mu.Unlock()
	if err := m.apiTokenLoadLocked(); err != nil {
		ErrReturn(c, "inner error")
		return
	}
	views := []apiTokenView{}
	for _, r := range m.apiTokens.records {
		if r.User == user {
			views = append(views, r.view())
		}
	}
	perms, _, err := m.accountPermissionsLocked(user)
	if err != nil {
		ErrReturn(c, "inner error")
		return
	}
	if perms == nil {
		perms = []share.Permission{}
	}
	OkReturn(c, gin.H{"Tokens": views, "AccountPermissions": perms})
}

func (m *webMgr) apiTokenCreate(c *gin.Context) {
	user, ok := m.apiTokenCookieUser(c)
	if !ok {
		return
	}
	var req struct {
		Name        string
		Permissions []string
		ExpireDays  int // 0 表示不过期
	}
	if err := c.BindJSON(&req); err != nil {
		ErrReturn(c, "invalid request")
		return
	}
	req.Name = strings.TrimSpace(req.Name)
	if req.Name == "" || req.ExpireDays < 0 {
		ErrReturn(c, "invalid request")
		return
	}
	raw, err := newApiTokenRaw()
	if err != nil {
		ErrReturn(c, "inner error")
		return
	}
	now := time.Now().Unix()
	rec := apiTokenRecord{
		ID:          newApiTokenID(),
		Name:        req.Name,
		User:        user,
		Hash:        hashApiToken(raw),
		Token:       raw,
		Hint:        raw[:len(apiTokenPrefix)+4],
		Permissions: req.Permissions,
		CreatedAt:   now,
	}
	if req.ExpireDays > 0 {
		rec.ExpireAt = now + int64(req.ExpireDays)*24*60*60
	}

	m.apiTokens.mu.Lock()
	defer m.apiTokens.mu.Unlock()
	if err := m.apiTokenLoadLocked(); err != nil {
		ErrReturn(c, "inner error")
		return
	}
	m.apiTokens.records = append(m.apiTokens.records, rec)
	if err := m.apiTokenSaveLocked(); err != nil {
		m.apiTokens.records = m.apiTokens.records[:len(m.apiTokens.records)-1]
		ErrReturn(c, "inner error")
		return
	}
	info := fmt.Sprintf("create api token usr[%s] name[%s] ip[%s]", user, rec.Name, requestIP(c))
	m.plat.log.Info("PLAT", info)
	if err := m.plat.push.Push("账号安全", info, false); err != nil {
		m.plat.log.Warning("PLAT", "push error [%s]", err.Error())
	}
	OkReturn(c, gin.H{"Token": raw, "Record": rec.view()})
}

func (m *webMgr) apiTokenUpdate(c *gin.Context) {
	user, ok := m.apiTokenCookieUser(c)
	if !ok {
		return
	}
	var req struct {
		ID          string
		Name        string
		Permissions []string
	}
	if err := c.BindJSON(&req); err != nil {
		ErrReturn(c, "invalid request")
		return
	}
	m.apiTokens.mu.Lock()
	defer m.apiTokens.mu.Unlock()
	if err := m.apiTokenLoadLocked(); err != nil {
		ErrReturn(c, "inner error")
		return
	}
	idx := slices.IndexFunc(m.apiTokens.records, func(r apiTokenRecord) bool { return r.ID == req.ID && r.User == user })
	if idx < 0 {
		ErrReturn(c, "token not exist")
		return
	}
	rec := &m.apiTokens.records[idx]
	if name := strings.TrimSpace(req.Name); name != "" {
		rec.Name = name
	}
	rec.Permissions = req.Permissions
	if err := m.apiTokenSaveLocked(); err != nil {
		ErrReturn(c, "inner error")
		return
	}
	OkReturn(c, rec.view())
}

func (m *webMgr) apiTokenDelete(c *gin.Context) {
	user, ok := m.apiTokenCookieUser(c)
	if !ok {
		return
	}
	var req struct{ ID string }
	if err := c.BindJSON(&req); err != nil {
		ErrReturn(c, "invalid request")
		return
	}
	m.apiTokens.mu.Lock()
	defer m.apiTokens.mu.Unlock()
	if err := m.apiTokenLoadLocked(); err != nil {
		ErrReturn(c, "inner error")
		return
	}
	before := len(m.apiTokens.records)
	m.apiTokens.records = slices.DeleteFunc(m.apiTokens.records, func(r apiTokenRecord) bool { return r.ID == req.ID && r.User == user })
	if len(m.apiTokens.records) == before {
		ErrReturn(c, "token not exist")
		return
	}
	if err := m.apiTokenSaveLocked(); err != nil {
		ErrReturn(c, "inner error")
		return
	}
	m.plat.log.Info("PLAT", "delete api token usr[%s] id[%s]", user, req.ID)
	OkReturn(c, nil)
}

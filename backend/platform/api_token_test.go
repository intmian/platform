package platform

import (
	"net/http/httptest"
	"slices"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/intmian/platform/backend/share"
)

func TestEffectiveApiTokenPerms(t *testing.T) {
	account := []share.Permission{"admin", "todone"}
	if got := effectiveApiTokenPerms(account, nil); !slices.Equal(got, account) {
		t.Fatalf("follow account: %v", got)
	}
	if got := effectiveApiTokenPerms(account, []string{"todone", "money"}); !slices.Equal(got, []share.Permission{"todone"}) {
		t.Fatalf("narrowed: %v", got)
	}
	if got := effectiveApiTokenPerms(nil, []string{"admin"}); len(got) != 0 {
		t.Fatalf("limit cannot widen: %v", got)
	}
}

func TestBearerApiToken(t *testing.T) {
	raw, err := newApiTokenRaw()
	if err != nil || !strings.HasPrefix(raw, apiTokenPrefix) || len(raw) < 40 {
		t.Fatalf("raw %q %v", raw, err)
	}
	cases := map[string]bool{"Bearer " + raw: true, "Bearer abc": false, raw: false, "": false}
	for h, want := range cases {
		c, _ := gin.CreateTestContext(httptest.NewRecorder())
		c.Request = httptest.NewRequest("POST", "/", nil)
		if h != "" {
			c.Request.Header.Set("Authorization", h)
		}
		if _, ok := bearerApiToken(c); ok != want {
			t.Fatalf("%q: got %v", h, ok)
		}
	}
}

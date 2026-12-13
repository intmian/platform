package mods

import "testing"

func TestMatchMediaMark(t *testing.T) {
	marks := []MediaMark{
		{Match: "autohome.com.cn", Label: MediaMarkPaid},
		{Match: "观察者网", Label: MediaMarkPropagand},
	}
	cases := []struct {
		url, source, want string
	}{
		{"https://club.autohome.com.cn/bbs/1.html", "论坛", MediaMarkPaid},
		{"https://autohome.com.cn/a", "", MediaMarkPaid},
		{"https://notautohome.com.cn/a", "", ""},
		{"https://www.163.com/dy/1", "观察者网", MediaMarkPropagand},
		{"https://www.163.com/dy/2", "上游新闻", ""},
	}
	for _, c := range cases {
		if got := matchMediaMark(marks, c.url, c.source); got != c.want {
			t.Errorf("matchMediaMark(%q,%q)=%q want %q", c.url, c.source, got, c.want)
		}
	}
}

func TestNormalizeMediaMarks(t *testing.T) {
	got, err := normalizeMediaMarks([]MediaMark{{Match: " a.com ", Label: MediaMarkPaid}, {Match: "A.com", Label: MediaMarkPropagand}, {Match: "", Label: MediaMarkPaid}})
	if err != nil || len(got) != 1 || got[0].Match != "a.com" {
		t.Fatalf("unexpected: %+v %v", got, err)
	}
	if _, err := normalizeMediaMarks([]MediaMark{{Match: "b", Label: "别的"}}); err == nil {
		t.Fatal("bad label should fail")
	}
}

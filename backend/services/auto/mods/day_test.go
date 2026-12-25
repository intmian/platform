package mods

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"os"
	"strings"
	"testing"
	"time"
)

type weatherTransport func(*http.Request) (*http.Response, error)

func (f weatherTransport) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

func weatherClient(t *testing.T, failHost string) *http.Client {
	return &http.Client{Transport: weatherTransport(func(r *http.Request) (*http.Response, error) {
		var body string
		q := r.URL.Query()
		switch r.URL.Host {
		case "geocoding-api.open-meteo.com":
			if q.Get("name") != "杭州" {
				t.Fatal(q)
			}
			body = `{"results":[{"name":"杭州","latitude":30.29,"longitude":120.16}]}`
		case "api.open-meteo.com":
			if q.Get("start_date") != "2026-12-24" || q.Get("end_date") != "2026-12-27" || q.Get("timezone") != "Asia/Shanghai" {
				t.Fatal(q)
			}
			body = `{"daily":{"time":["2026-12-24","2026-12-25","2026-12-26"],"temperature_2m_min":[3,-1.6,0],"temperature_2m_max":[12,9.9,8],"weather_code":[3,61,1]},
			"hourly":{"time":["2026-12-24T09:00","2026-12-25T01:00","2026-12-25T08:00","2026-12-25T20:00"],"weather_code":[63,61,2,0],"uv_index":[4,null,0],"precipitation_probability":[100,88,0,0]}}`
		case "air-quality-api.open-meteo.com":
			if q.Get("hourly") != "us_aqi" || q.Get("end_date") != "2026-12-25" {
				t.Fatal(q)
			}
			body = `{"hourly":{"time":["2026-12-25T08:00","2026-12-25T20:00"],"us_aqi":[53,20]}}`
		default:
			t.Fatalf("unexpected url %s", r.URL)
		}
		status := 200
		if r.URL.Host == failHost {
			status = 503
		}
		return &http.Response{StatusCode: status, Status: http.StatusText(status), Body: io.NopCloser(strings.NewReader(body))}, nil
	})}
}

func TestReportWeather(t *testing.T) {
	now := time.Date(2026, 12, 25, 8, 23, 0, 0, beijingLocation())
	for _, fail := range []string{"", "air-quality-api.open-meteo.com", "api.open-meteo.com", "geocoding-api.open-meteo.com"} {
		w, err := fetchReportWeather(context.Background(), weatherClient(t, fail), "杭州", now)
		if (err != nil) != (fail != "") {
			t.Fatalf("%s: %v", fail, err)
		}
		report := sampleDigestReport()
		report.Weather = w
		reply := strings.Replace(validPublicDigestJSON(), "{", `{"weatherTips":{"提醒":"带外套","穿衣":"穿外套","通勤":"风小","户外":"下午出门","防晒":"紫外线弱","空气":"下午开窗","趋势":"明天降温","空调":"开暖气"},`, 1)
		chat := &fakeDigestChat{replies: []string{reply}}
		d, err := generateDayDigest(report, chat)
		if err != nil || chat.calls != 1 || d.Overview == "" {
			t.Fatalf("digest: %v", err)
		}
		if fail != "" && !strings.HasPrefix(fail, "air-") {
			if len(d.WeatherTips) != 0 || d.PushBrief.Outfit != "" || d.PushBrief.WeatherLine != "" {
				t.Fatal("weather should be absent")
			}
			continue
		}
		if d.PushBrief.WeatherLine != "杭州 · 多云转晴，-2～10℃" || d.PushBrief.Outfit != "带外套" {
			t.Fatal(d.PushBrief)
		}
		if len(w.hours) != 3 || w.hours[0].UV != nil || w.hours[2].UV != nil || !strings.Contains(chat.prompts[0], `"precipPct":0`) {
			t.Fatal(w.hours)
		}
		if fail == "" {
			if w.AQI == nil || *w.AQI != 53 || w.hours[0].AQI != nil || *w.hours[2].AQI != 20 || len(d.WeatherTips) != 7 {
				t.Fatal(w, d.WeatherTips)
			}
		} else if w.AQI != nil || len(d.WeatherTips) != 6 || d.WeatherTips[4].Name != "趋势" {
			t.Fatal(d.WeatherTips)
		}
		report.Digest = d
		saved, err := json.Marshal(report)
		if err != nil || strings.Contains(string(saved), "precipPct") || !strings.Contains(string(saved), "下午出门") {
			t.Fatal(string(saved), err)
		}
	}
}

func TestLiveOpenMeteo(t *testing.T) {
	if os.Getenv("LIVE_OPEN_METEO") != "1" {
		t.Skip("manual public weather check")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 12*time.Second)
	defer cancel()
	w, err := fetchReportWeather(ctx, http.DefaultClient, "杭州", time.Now().In(beijingLocation()))
	if err != nil {
		t.Fatal(err)
	}
	if len(w.hours) != 24 || len(w.trend) != 4 || w.AQI == nil || w.hours[12].UV == nil {
		t.Fatalf("incomplete weather: %+v", w)
	}
	t.Log(w.City, w.Daily, "AQI", *w.AQI, "UV", *w.hours[12].UV)
}

func TestPeriodSkyCommuteRain(t *testing.T) {
	hours := []weatherHour{{Hour: "08:00", Sky: "晴"}, {Hour: "12:00", Sky: "晴"}, {Hour: "18:00", Sky: "阵雨"}, {Hour: "20:00", Sky: "多云"}}
	if got := periodSky(hours, "07:00", "19:00"); got != "有雨" {
		t.Fatal(got)
	}
	if got := periodSky(hours, "19:00", "24:00"); got != "多云" {
		t.Fatal(got)
	}
}

func TestLegacyReportAndPartialWeatherTips(t *testing.T) {
	report := sampleDigestReport()
	old := `{"Weather":{"daily":[{"textDay":"多云","windScaleDay":"2","humidity":"67"}]},"WeatherIndex":{"daily":[{"name":"穿衣指数","level":"2"}]}}`
	if err := json.Unmarshal([]byte(old), report); err != nil {
		t.Fatal(err)
	}
	if report.Weather.Daily[0].Humidity != "67" || !strings.Contains(string(report.WeatherIndex), "穿衣指数") {
		t.Fatal(report)
	}
	reply := strings.Replace(validPublicDigestJSON(), "{", `{"weatherTips":{"空气":"开窗","防晒":"很强","通勤":false,"穿衣":"带外套"},`, 1)
	chat := &fakeDigestChat{replies: []string{reply}}
	d, err := generateDayDigest(report, chat)
	if err != nil || chat.calls != 1 || len(d.WeatherTips) != 1 || d.WeatherTips[0].Name != "穿衣" {
		t.Fatal(d, err)
	}
}

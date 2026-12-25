package mods

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	"github.com/intmian/mian_go_lib/xstorage"
	"github.com/intmian/platform/backend/services/auto/setting"
	"github.com/intmian/platform/backend/services/auto/tool"
)

// 保留旧日报 Weather.daily 的展示字段。分时数据只送给摘要模型，不随日报存储。
type reportWeather struct {
	City  string       `json:"city,omitempty"`
	Daily []weatherDay `json:"daily,omitempty"`
	AQI   *int         `json:"aqi,omitempty"`
	date  string
	hours []weatherHour
	trend []weatherTrend
}

type weatherDay struct {
	TextDay      string `json:"textDay"`
	TextNight    string `json:"textNight"`
	TempMin      string `json:"tempMin"`
	TempMax      string `json:"tempMax"`
	WindDirDay   string `json:"windDirDay,omitempty"`
	WindScaleDay string `json:"windScaleDay,omitempty"`
	Humidity     string `json:"humidity,omitempty"`
}

type weatherTrend struct {
	Date string `json:"date"`
	Min  int    `json:"min"`
	Max  int    `json:"max"`
	Sky  string `json:"sky,omitempty"`
}

type weatherHour struct {
	Hour     string `json:"hour"`
	Sky      string `json:"sky,omitempty"`
	Temp     *int   `json:"temp,omitempty"`
	Feels    *int   `json:"feels,omitempty"`
	Rain     *int   `json:"precipPct,omitempty"`
	Wind     *int   `json:"windKmh,omitempty"`
	Humidity *int   `json:"humidity,omitempty"`
	UV       *int   `json:"uv,omitempty"`
	AQI      *int   `json:"aqi,omitempty"`
}

type meteoForecast struct {
	Daily struct {
		Time []string   `json:"time"`
		Min  []*float64 `json:"temperature_2m_min"`
		Max  []*float64 `json:"temperature_2m_max"`
		Code []*float64 `json:"weather_code"`
	} `json:"daily"`
	Hourly struct {
		Time     []string   `json:"time"`
		Code     []*float64 `json:"weather_code"`
		Temp     []*float64 `json:"temperature_2m"`
		Feels    []*float64 `json:"apparent_temperature"`
		Rain     []*float64 `json:"precipitation_probability"`
		Wind     []*float64 `json:"wind_speed_10m"`
		Humidity []*float64 `json:"relative_humidity_2m"`
		UV       []*float64 `json:"uv_index"`
	} `json:"hourly"`
}

func loadReportWeather() reportWeather {
	v, err := setting.GSetting.Get("auto.weather.city")
	if err != nil || v == nil {
		tool.GLog.WarningErr("auto.Day", errors.Join(errors.New("读取天气城市失败"), err))
		return reportWeather{}
	}
	city := strings.TrimSpace(xstorage.ToBase[string](v))
	if city == "" {
		return reportWeather{}
	}
	ctx, cancel := context.WithTimeout(context.Background(), 12*time.Second)
	defer cancel()
	weather, err := fetchReportWeather(ctx, http.DefaultClient, city, time.Now().In(beijingLocation()))
	if err != nil {
		tool.GLog.WarningErr("auto.Day", err)
	}
	return weather
}

func meteoGet(ctx context.Context, client *http.Client, endpoint string, params url.Values, dest any) error {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint+"?"+params.Encode(), nil)
	if err != nil {
		return err
	}
	resp, err := client.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("%s: %s", endpoint, resp.Status)
	}
	return json.NewDecoder(io.LimitReader(resp.Body, 1<<20)).Decode(dest)
}

// 各接口按北京时间返回，按日期和小时关联。空气质量缺失时仍返回天气。
func fetchReportWeather(ctx context.Context, client *http.Client, city string, now time.Time) (reportWeather, error) {
	var geo struct {
		Results []struct {
			Name                string
			Latitude, Longitude *float64
		}
	}
	params := url.Values{"name": {city}, "language": {"zh"}, "count": {"1"}}
	if err := meteoGet(ctx, client, "https://geocoding-api.open-meteo.com/v1/search", params, &geo); err != nil {
		return reportWeather{}, fmt.Errorf("天气城市查询: %w", err)
	}
	if len(geo.Results) == 0 || geo.Results[0].Latitude == nil || geo.Results[0].Longitude == nil {
		return reportWeather{}, fmt.Errorf("未找到天气城市 %s", city)
	}
	loc := geo.Results[0]
	start := now.Format(time.DateOnly)
	params = url.Values{
		"latitude":   {fmt.Sprint(*loc.Latitude)},
		"longitude":  {fmt.Sprint(*loc.Longitude)},
		"timezone":   {"Asia/Shanghai"},
		"start_date": {now.AddDate(0, 0, -1).Format(time.DateOnly)},
		"end_date":   {now.AddDate(0, 0, 2).Format(time.DateOnly)},
		"daily":      {"temperature_2m_min,temperature_2m_max,weather_code"},
		"hourly":     {"weather_code,temperature_2m,apparent_temperature,precipitation_probability,wind_speed_10m,relative_humidity_2m,uv_index"},
	}
	var f meteoForecast
	if err := meteoGet(ctx, client, "https://api.open-meteo.com/v1/forecast", params, &f); err != nil {
		return reportWeather{}, fmt.Errorf("天气预报: %w", err)
	}
	weather, err := f.today(loc.Name, start)
	if err != nil {
		return reportWeather{}, err
	}
	params.Del("daily")
	params.Set("hourly", "us_aqi")
	params.Set("start_date", start)
	params.Set("end_date", start)
	var air struct {
		Hourly struct {
			Time []string   `json:"time"`
			AQI  []*float64 `json:"us_aqi"`
		}
	}
	if err := meteoGet(ctx, client, "https://air-quality-api.open-meteo.com/v1/air-quality", params, &air); err != nil {
		return weather, fmt.Errorf("空气质量: %w", err)
	}
	byTime := make(map[string]*int)
	for i, t := range air.Hourly.Time {
		byTime[t] = rounded(air.Hourly.AQI, i)
	}
	for i, h := range weather.hours {
		weather.hours[i].AQI = byTime[start+"T"+h.Hour]
	}
	weather.AQI = byTime[now.Format("2006-01-02T15:00")]
	return weather, nil
}

func rounded(values []*float64, i int) *int {
	if i >= len(values) || values[i] == nil {
		return nil
	}
	n := int(math.Round(*values[i]))
	return &n
}

func (f meteoForecast) today(city, date string) (reportWeather, error) {
	w := reportWeather{City: city, date: date}
	var day weatherDay
	for i, d := range f.Daily.Time {
		lo, hi := rounded(f.Daily.Min, i), rounded(f.Daily.Max, i)
		if lo == nil || hi == nil || *lo > *hi {
			continue
		}
		sky := skyText(rounded(f.Daily.Code, i))
		w.trend = append(w.trend, weatherTrend{Date: d, Min: *lo, Max: *hi, Sky: sky})
		if d == date {
			day = weatherDay{TextDay: sky, TempMin: strconv.Itoa(*lo), TempMax: strconv.Itoa(*hi)}
		}
	}
	if day.TempMin == "" {
		return reportWeather{}, errors.New("缺少当天天气预报")
	}
	h := f.Hourly
	for i, t := range h.Time {
		if !strings.HasPrefix(t, date+"T") {
			continue
		}
		w.hours = append(w.hours, weatherHour{
			Hour: strings.TrimPrefix(t, date+"T"), Sky: skyText(rounded(h.Code, i)),
			Temp: rounded(h.Temp, i), Feels: rounded(h.Feels, i), Rain: rounded(h.Rain, i),
			Wind: rounded(h.Wind, i), Humidity: rounded(h.Humidity, i), UV: rounded(h.UV, i),
		})
	}
	// 全天代码取最剧烈的现象，可能只在凌晨下过雨。日报单独概括白天和晚间。
	if sky := periodSky(w.hours, "07:00", "19:00"); sky != "" {
		day.TextDay = sky
	}
	day.TextNight = periodSky(w.hours, "19:00", "24:00")
	w.Daily = []weatherDay{day}
	return w, nil
}

func periodSky(hours []weatherHour, start, end string) string {
	counts := map[string]int{}
	best := ""
	// 众数会漏掉通勤时段的短时降水，单独保留雨雪和雷暴。
	precip := ""
	for _, h := range hours {
		if h.Hour < start || h.Hour >= end || h.Sky == "" {
			continue
		}
		switch {
		case strings.Contains(h.Sky, "雷"), h.Sky == "冻雨":
			return h.Sky
		case strings.Contains(h.Sky, "雪"):
			precip = "有雪"
		case strings.Contains(h.Sky, "雨") && precip == "":
			precip = "有雨"
		}
		counts[h.Sky]++
		if counts[h.Sky] > counts[best] {
			best = h.Sky
		}
	}
	if precip != "" && !strings.ContainsAny(best, "雨雪") {
		return precip
	}
	return best
}

// Open-Meteo 的 WMO 天气代码。
func skyText(code *int) string {
	if code == nil {
		return ""
	}
	switch *code {
	case 0, 1:
		return "晴"
	case 2:
		return "多云"
	case 3:
		return "阴"
	case 45, 48:
		return "雾"
	case 51, 53, 55:
		return "毛毛雨"
	case 56, 57, 66, 67:
		return "冻雨"
	case 61:
		return "小雨"
	case 63:
		return "中雨"
	case 65:
		return "大雨"
	case 71, 77:
		return "小雪"
	case 73:
		return "中雪"
	case 75:
		return "大雪"
	case 80, 81, 82:
		return "阵雨"
	case 85, 86:
		return "阵雪"
	case 95:
		return "雷雨"
	case 96, 99:
		return "雷雨伴冰雹"
	}
	return ""
}

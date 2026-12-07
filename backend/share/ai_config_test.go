package share

import (
	"context"
	"testing"

	aiv2 "github.com/intmian/mian_go_lib/tool/ai/v2"
	"github.com/intmian/mian_go_lib/tool/misc"
	"github.com/intmian/mian_go_lib/xstorage"
)

func newTestAIConfig(t *testing.T) *xstorage.CfgExt {
	t.Helper()
	storage, err := xstorage.NewXStorage(xstorage.XStorageSetting{
		Property: misc.CreateProperty(xstorage.MultiSafe, xstorage.UseCache),
	})
	if err != nil {
		t.Fatalf("new storage failed: %v", err)
	}
	cfg, err := xstorage.NewCfgExt(storage)
	if err != nil {
		t.Fatalf("new cfg failed: %v", err)
	}
	for _, param := range DefaultAIConfigParams() {
		if err := cfg.AddParam(param); err != nil {
			t.Fatalf("add param %s failed: %v", param.Key, err)
		}
	}
	return cfg
}

func TestGetAIPlatformConfigEmptyReturnsDefaultV2(t *testing.T) {
	cfg := newTestAIConfig(t)
	loaded, err := GetAIPlatformConfig(cfg)
	if err != nil {
		t.Fatalf("GetAIPlatformConfig failed: %v", err)
	}
	if loaded.Version != 2 || len(loaded.Businesses) != len(fixedAIBusinesses) {
		t.Fatalf("unexpected default v2 config: %#v", loaded)
	}
}

func TestAIPlatformConfigRejectsQueueModelTypeMismatch(t *testing.T) {
	config := AIPlatformConfig{
		Version: 2,
		Providers: []AIProviderConfig{{
			ID:       "default",
			Protocol: AIProviderProtocolOpenAI,
			Models:   []aiv2.ModelConfig{{ID: "text-model", Name: "text-upstream", Type: aiv2.ModelTypeText}},
		}},
		Queues: []AIModelQueue{{
			ID:    "bad",
			Type:  aiv2.ModelTypeSTT,
			Items: []AIModelQueueItem{{ProviderID: "default", ModelID: "text-model"}},
		}},
	}
	if err := config.Validate(); err == nil {
		t.Fatal("expected queue/model type mismatch")
	}
}

func TestResolveAIModelCallProtocolInheritsProviderByModelType(t *testing.T) {
	tests := []struct {
		modelType aiv2.ModelType
		want      aiv2.ModelCallProtocol
	}{
		{modelType: aiv2.ModelTypeText, want: aiv2.ModelCallProtocolOpenAIText},
		{modelType: aiv2.ModelTypeSTT, want: aiv2.ModelCallProtocolOpenAISTT},
	}

	deepSeek, err := ResolveAIModelCallProtocol(AIProviderProtocolDeepSeek, aiv2.ModelConfig{Type: aiv2.ModelTypeText})
	if err != nil || deepSeek != aiv2.ModelCallProtocolDeepSeekText {
		t.Fatalf("DeepSeek text protocol = %q, %v", deepSeek, err)
	}
	if _, err := ResolveAIModelCallProtocol(AIProviderProtocolDeepSeek, aiv2.ModelConfig{Type: aiv2.ModelTypeSTT}); err == nil {
		t.Fatal("DeepSeek STT inheritance should require an explicit protocol")
	}
	for _, tt := range tests {
		got, err := ResolveAIModelCallProtocol(AIProviderProtocolOpenAI, aiv2.ModelConfig{Type: tt.modelType})
		if err != nil || got != tt.want {
			t.Fatalf("type %q protocol = %q, %v; want %q", tt.modelType, got, err, tt.want)
		}
	}

	override := aiv2.ModelConfig{Type: aiv2.ModelTypeSTT, CallProtocol: aiv2.ModelCallProtocolDashScopeFunASR}
	got, err := ResolveAIModelCallProtocol(AIProviderProtocolOpenAI, override)
	if err != nil || got != aiv2.ModelCallProtocolDashScopeFunASR {
		t.Fatalf("override protocol = %q, %v", got, err)
	}

	realtimeOverride := aiv2.ModelConfig{Type: aiv2.ModelTypeSTT, CallProtocol: aiv2.ModelCallProtocolDashScopeFunASRRealtime}
	got, err = ResolveAIModelCallProtocol(AIProviderProtocolOpenAI, realtimeOverride)
	if err != nil || got != aiv2.ModelCallProtocolDashScopeFunASRRealtime {
		t.Fatalf("realtime override protocol = %q, %v", got, err)
	}
}

func TestAIPlatformConfigRoundTripPreservesExistingModelIDAndInheritedProtocol(t *testing.T) {
	cfg := newTestAIConfig(t)
	config := AIPlatformConfig{
		Version: 2,
		Providers: []AIProviderConfig{{
			ID:       "existing-provider",
			Name:     "Existing Provider",
			Protocol: AIProviderProtocolOpenAI,
			BaseURL:  "https://example.com/v1",
			Token:    "test-token",
			Models: []aiv2.ModelConfig{{
				ID:   "user-defined-model-id",
				Name: "upstream-model-name",
				Type: aiv2.ModelTypeSTT,
			}},
		}},
		Queues: []AIModelQueue{{
			ID:    "existing-stt",
			Name:  "Existing STT",
			Type:  aiv2.ModelTypeSTT,
			Items: []AIModelQueueItem{{ProviderID: "existing-provider", ModelID: "user-defined-model-id"}},
		}},
		Businesses: []AIBusinessConfig{{Scene: AISceneTranscribe, Type: aiv2.ModelTypeSTT, QueueID: "existing-stt"}},
	}

	if err := SaveAIPlatformConfig(cfg, config); err != nil {
		t.Fatalf("SaveAIPlatformConfig: %v", err)
	}
	loaded, err := GetAIPlatformConfig(cfg)
	if err != nil {
		t.Fatalf("GetAIPlatformConfig: %v", err)
	}
	if got := loaded.Providers[0].ID; got != "existing-provider" {
		t.Fatalf("provider ID = %q, want preserved existing ID", got)
	}
	if got := loaded.Providers[0].Models[0].ID; got != "user-defined-model-id" {
		t.Fatalf("model ID = %q, want preserved existing ID", got)
	}
	if got := loaded.Queues[0].Items[0].ModelID; got != "user-defined-model-id" {
		t.Fatalf("queue model ID = %q, want preserved reference", got)
	}
	if got := loaded.Queues[0].Items[0].ProviderID; got != "existing-provider" {
		t.Fatalf("queue provider ID = %q, want preserved reference", got)
	}
	protocol, err := ResolveAIModelCallProtocol(loaded.Providers[0].Protocol, loaded.Providers[0].Models[0])
	if err != nil || protocol != aiv2.ModelCallProtocolOpenAISTT {
		t.Fatalf("inherited protocol = %q, %v; want %q", protocol, err, aiv2.ModelCallProtocolOpenAISTT)
	}
}

func TestRunTextQueueReportsFailedAttempt(t *testing.T) {
	config := AIPlatformConfig{
		Version: 2,
		Providers: []AIProviderConfig{{
			ID:       "default",
			Protocol: AIProviderProtocolOpenAI,
			Models:   []aiv2.ModelConfig{{ID: "text-model", Name: "text-upstream", Type: aiv2.ModelTypeText}},
		}},
		Queues: []AIModelQueue{{
			ID:    "text",
			Type:  aiv2.ModelTypeText,
			Items: []AIModelQueueItem{{ProviderID: "default", ModelID: "text-model"}},
		}},
	}

	result, err := config.RunTextQueueContext(context.Background(), "text", "hello")
	if err == nil {
		t.Fatal("expected missing-token error")
	}
	if len(result.Attempts) != 1 || result.Attempts[0].Success || result.Attempts[0].Error != "provider token is empty" {
		t.Fatalf("unexpected attempts: %#v", result.Attempts)
	}
	if result.Error == "" {
		t.Fatal("expected result error")
	}
}

func TestAIProviderRequestBaseURLWithProxy(t *testing.T) {
	cases := []struct {
		provider AIProviderConfig
		want     string
	}{
		{AIProviderConfig{Protocol: AIProviderProtocolOpenAI, BaseURL: "https://relay.example/v1"}, "https://relay.example/v1"},
		{AIProviderConfig{Protocol: AIProviderProtocolOpenAI, ProxyURL: "https://p.workers.dev/"}, "https://p.workers.dev/api.openai.com/v1"},
		{AIProviderConfig{Protocol: AIProviderProtocolOpenAI, BaseURL: "https://openrouter.ai/api/v1/", ProxyURL: "https://p.workers.dev"}, "https://p.workers.dev/openrouter.ai/api/v1/"},
		{AIProviderConfig{Protocol: AIProviderProtocolDeepSeek, BaseURL: "https://api.deepseek.com", ProxyURL: "https://p.workers.dev"}, "https://p.workers.dev/api.deepseek.com"},
	}
	for _, c := range cases {
		if got := c.provider.RequestBaseURL(); got != c.want {
			t.Errorf("RequestBaseURL(%+v) = %q, want %q", c.provider, got, c.want)
		}
	}
	if got := RewriteURLForAIProxy("https://p.workers.dev", "https://openrouter.ai/api/v1/audio/transcriptions?x=1"); got != "https://p.workers.dev/openrouter.ai/api/v1/audio/transcriptions?x=1" {
		t.Errorf("RewriteURLForAIProxy = %q", got)
	}
}

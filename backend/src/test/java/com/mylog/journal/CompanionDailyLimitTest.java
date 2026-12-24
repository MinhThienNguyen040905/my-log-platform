package com.mylog.journal;

import com.mylog.journal.application.CompanionAiLimitReachedException;
import com.mylog.journal.application.CompanionAiQuota;
import com.mylog.journal.application.CompanionResponder;
import com.mylog.journal.application.WritingSuggestionService;
import com.mylog.journal.application.command.CompanionTurnCommand;
import com.mylog.journal.application.result.CompanionReply;
import com.mylog.journal.infrastructure.LlmCompanionResponder;
import com.mylog.journal.infrastructure.TemplateCompanionResponder;
import com.mylog.safety.application.RiskLevel;
import com.mylog.safety.application.SafetyDecision;
import com.mylog.safety.application.SafetyScreeningUseCase;
import com.mylog.user.application.UserProfileUseCase;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

/** Daily AI-turn limit of the companion (spec 10-companion §3b), with synthetic drafts only. */
class CompanionDailyLimitTest {
    private static final String CLOUDFLARE_DAILY_LIMIT_BODY = """
            {"result":null,"success":false,"errors":[{"code":3036,"message":"Account limited: you have used up \
            your daily free allocation of 10,000 neurons, please upgrade to Cloudflare's Workers Paid plan"}],"messages":[]}""";

    private final UUID userId = UUID.randomUUID();
    private final UserProfileUseCase users = mock(UserProfileUseCase.class);
    private final ObjectMapper mapper = new ObjectMapper();

    // ---- WritingSuggestionService: per-user cap ----

    @Test void overTheDailyCapReturnsDailyLimitWithoutCallingTheResponder() {
        when(users.isConsentGranted(userId, "AI_PROCESSING")).thenReturn(true);
        CompanionResponder responder = aiResponder();
        var service = new WritingSuggestionService(users, text -> decision("ALLOW"), responder, null,
                id -> false, true);

        var result = service.suggest(userId, turn("FREE_TEXT", "Synthetic ordinary draft"));

        assertEquals("DAILY_LIMIT", result.status());
        assertTrue(result.reply().reply().contains("hết lượt gợi ý"));
        assertTrue(result.reply().questions().isEmpty());
        assertTrue(result.reply().immediateActions().isEmpty());
        assertTrue(result.reply().chips().isEmpty());
        verify(responder, never()).respond(any(), any());
    }

    @Test void safetyStillRunsBeforeTheCapAndRiskyTurnsDoNotConsumeIt() {
        when(users.isConsentGranted(userId, "AI_PROCESSING")).thenReturn(true);
        CompanionAiQuota quota = mock(CompanionAiQuota.class);
        var service = new WritingSuggestionService(users, text -> decision("SAFETY_FLOW"), aiResponder(), null,
                quota, true);

        assertEquals("SAFETY_FLOW", service.suggest(userId, turn("FREE_TEXT", "Synthetic risk")).status());
        verifyNoInteractions(quota);
    }

    @Test void onlyAiTurnsCountAgainstTheCap() {
        when(users.isConsentGranted(userId, "AI_PROCESSING")).thenReturn(true);
        AtomicInteger consumed = new AtomicInteger();
        CompanionAiQuota quota = id -> consumed.incrementAndGet() <= 20;
        CompanionResponder ai = aiResponder();
        var service = new WritingSuggestionService(users, text -> decision("ALLOW"), ai, null, quota, true);

        service.suggest(userId, turn("OPEN", ""));
        service.suggest(userId, turn("FREE_TEXT", "Synthetic message"));
        service.suggest(userId, turn("TOOL_COMPLETED", ""));
        service.suggest(userId, turn("CLOSING", ""));
        assertEquals(2, consumed.get());

        // A template-only responder never touches the AI cap.
        CompanionResponder templateOnly = mock(CompanionResponder.class);
        when(templateOnly.respond(any(), any())).thenReturn(reply());
        new WritingSuggestionService(users, text -> decision("ALLOW"), templateOnly, null, quota, true)
                .suggest(userId, turn("FREE_TEXT", "Synthetic message"));
        assertEquals(2, consumed.get());
    }

    @Test void providerOutOfQuotaDuringTheTurnBecomesDailyLimit() {
        when(users.isConsentGranted(userId, "AI_PROCESSING")).thenReturn(true);
        CompanionResponder responder = aiResponder();
        when(responder.respond(any(), any())).thenThrow(new CompanionAiLimitReachedException());
        var service = new WritingSuggestionService(users, text -> decision("ALLOW"), responder, null,
                id -> true, true);

        assertEquals("DAILY_LIMIT", service.suggest(userId, turn("FREE_TEXT", "Synthetic message")).status());
    }

    // ---- LlmCompanionResponder: provider daily allocation ----

    @Test void cloudflareDailyAllocationStopsCallsUntilNextUtcMidnight() {
        MutableClock clock = new MutableClock(Instant.parse("2026-12-10T15:00:00Z"));
        AtomicInteger calls = new AtomicInteger();
        AtomicReference<LlmCompanionResponder.HttpTransport.Response> next = new AtomicReference<>(
                new LlmCompanionResponder.HttpTransport.Response(429, CLOUDFLARE_DAILY_LIMIT_BODY));
        LlmCompanionResponder responder = llm((uri, key, timeout, body) -> {
            calls.incrementAndGet();
            return next.get();
        }, clock);

        assertThrows(CompanionAiLimitReachedException.class, () -> responder.respond(turn("FREE_TEXT", "Synthetic")));
        assertEquals(1, calls.get());
        assertEquals(1, responder.providerDailyLimitHits());

        // Later the same UTC day: no provider call at all.
        clock.now = Instant.parse("2026-12-10T23:59:00Z");
        assertThrows(CompanionAiLimitReachedException.class, () -> responder.respond(turn("OPEN", "")));
        assertEquals(1, calls.get());

        // Template-only intents are unaffected.
        assertEquals("TEMPLATE", responder.respond(turn("CLOSING", "")).source());

        // After 00:00 UTC the provider is tried again.
        clock.now = Instant.parse("2026-12-11T00:00:01Z");
        next.set(new LlmCompanionResponder.HttpTransport.Response(500, "{}"));
        assertEquals("TEMPLATE", responder.respond(turn("FREE_TEXT", "Synthetic")).source());
        assertEquals(2, calls.get());
    }

    @Test void plainRateLimitKeepsTheTemplateFallbackAndDoesNotTripTheBreaker() {
        AtomicInteger calls = new AtomicInteger();
        LlmCompanionResponder responder = llm((uri, key, timeout, body) -> {
            calls.incrementAndGet();
            return new LlmCompanionResponder.HttpTransport.Response(429,
                    "{\"success\":false,\"errors\":[{\"code\":3040,\"message\":\"Capacity temporarily exceeded\"}]}");
        }, new MutableClock(Instant.parse("2026-12-10T15:00:00Z")));

        assertEquals("TEMPLATE", responder.respond(turn("FREE_TEXT", "Synthetic")).source());
        assertEquals("TEMPLATE", responder.respond(turn("FREE_TEXT", "Synthetic")).source());
        assertEquals(2, calls.get());
        assertEquals(0, responder.providerDailyLimitHits());
        assertTrue(responder.generatesWithAi());
    }

    /** Spec 14-admin UC-31: each provider call is recorded for its user, and recording never breaks the reply. */
    @Test void providerCallsAreRecordedForTheUser() {
        List<String> recorded = new java.util.ArrayList<>();
        AtomicReference<LlmCompanionResponder.HttpTransport.Response> next = new AtomicReference<>(
                new LlmCompanionResponder.HttpTransport.Response(200, "{\"usage\":{\"prompt_tokens\":120,\"completion_tokens\":30}}"));
        LlmCompanionResponder responder = llm((uri, key, timeout, body) -> next.get(), Clock.systemUTC())
                .recordingTo((user, model, in, out, latency, ok) -> {
                    recorded.add(user.equals(userId) + " " + in + " " + out + " " + ok);
                    throw new IllegalStateException("synthetic database failure");
                });

        assertEquals("TEMPLATE", responder.respond(userId, turn("FREE_TEXT", "Synthetic")).source());
        next.set(new LlmCompanionResponder.HttpTransport.Response(500, "{}"));
        responder.respond(userId, turn("FREE_TEXT", "Synthetic"));
        responder.respond(userId, turn("CLOSING", ""));

        assertEquals(List.of("true 120 30 true", "true 0 0 false"), recorded, "CLOSING never calls the provider");
    }

    private LlmCompanionResponder llm(LlmCompanionResponder.HttpTransport transport, Clock clock) {
        SafetyScreeningUseCase allow = text -> decision("ALLOW");
        return new LlmCompanionResponder("https://api.cloudflare.com/client/v4/accounts/synthetic/ai/v1/chat/completions",
                "@cf/aisingapore/gemma-sea-lion-v4-27b-it", "synthetic-test-key", 2000, mapper, transport,
                new TemplateCompanionResponder(), allow, true, clock);
    }

    private static CompanionResponder aiResponder() {
        CompanionResponder responder = mock(CompanionResponder.class);
        when(responder.generatesWithAi()).thenReturn(true);
        when(responder.respond(any(), any())).thenReturn(reply());
        return responder;
    }

    private static CompanionReply reply() {
        return new CompanionReply("Mình đang lắng nghe bạn đây.", List.of("Điều gì khiến bạn nhớ nhất hôm nay?"),
                null, List.of(), List.of(), "LISTENING", "GENERATED", "companion-openai-v2");
    }

    private static CompanionTurnCommand turn(String intent, String message) {
        return new CompanionTurnCommand(intent, message, null, "Synthetic draft about a long workday.", "sad",
                null, null, null, null, "TOOL_COMPLETED".equals(intent) ? "BREATHING_2MIN" : null, List.of());
    }

    private static SafetyDecision decision(String value) {
        return new SafetyDecision(RiskLevel.UNKNOWN, value, "rule-test", null, null, "policy-test", null, null);
    }

    private static final class MutableClock extends Clock {
        Instant now;
        MutableClock(Instant now) { this.now = now; }
        @Override public ZoneId getZone() { return ZoneOffset.UTC; }
        @Override public Clock withZone(ZoneId zone) { return this; }
        @Override public Instant instant() { return now; }
    }
}

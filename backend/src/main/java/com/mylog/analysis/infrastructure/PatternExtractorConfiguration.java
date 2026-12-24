package com.mylog.analysis.infrastructure;

import com.mylog.analysis.application.PatternExtractor;
import com.mylog.analysis.application.TopicGroupingAi;
import org.springframework.boot.autoconfigure.condition.ConditionalOnExpression;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.env.Environment;
import tools.jackson.databind.ObjectMapper;

import java.math.BigDecimal;
import java.net.http.HttpClient;

/**
 * Independent reader/grouping settings. Legacy patterns.extractor / patterns.ai remain the fallback;
 * selecting Gemini never silently sends reads to the paid grouping provider. Synthetic local prototype.
 */
@Configuration(proxyBeanMethods = false)
@ConditionalOnExpression("'${mylog.identity.enabled:false}' == 'true'")
class PatternExtractorConfiguration {
    @Bean
    @ConditionalOnExpression("'${mylog.patterns.reader.provider:${mylog.patterns.extractor:none}}' != 'none'")
    PatternExtractor patternExtractor(Environment env, ObjectMapper mapper) {
        String provider = env.getProperty("mylog.patterns.reader.provider", env.getProperty("mylog.patterns.extractor", "none"));
        return switch (provider) {
            case "fake" -> {
                requireProfile(env, true);
                yield new FakePatternExtractor();
            }
            case "openai" -> {
                requireProfile(env, false);
                yield new OpenAiPatternExtractor(setting(env, "reader", "endpoint", "https://api.openai.com/v1/chat/completions", true),
                        setting(env, "reader", "model", "", true), setting(env, "reader", "api-key", "", true),
                        Integer.parseInt(setting(env, "reader", "timeout-ms", "15000", true)), mapper,
                        price(env, "reader", "input", true), price(env, "reader", "output", true));
            }
            case "gemini" -> {
                requireProfile(env, false);
                yield new GeminiPatternExtractor(setting(env, "reader", "endpoint", "https://generativelanguage.googleapis.com/v1beta", false),
                        setting(env, "reader", "model", "gemini-3.5-flash-lite", false), setting(env, "reader", "api-key", "", false),
                        Integer.parseInt(setting(env, "reader", "timeout-ms", "45000", false)), mapper,
                        price(env, "reader", "input", false), price(env, "reader", "output", false),
                        GeminiPatternExtractor.defaultTransport(HttpClient.newHttpClient()));
            }
            default -> throw new IllegalArgumentException("Unsupported thinking-pattern extractor");
        };
    }

    @Bean
    @ConditionalOnExpression("'${mylog.patterns.grouping.provider:${mylog.patterns.extractor:none}}' != 'none'")
    TopicGroupingAi topicGroupingAi(Environment env, ObjectMapper mapper) {
        String provider = env.getProperty("mylog.patterns.grouping.provider", env.getProperty("mylog.patterns.extractor", "none"));
        return switch (provider) {
            case "fake" -> {
                requireProfile(env, true);
                yield new FakeTopicGroupingAi();
            }
            case "openai" -> {
                requireProfile(env, false);
                yield new OpenAiTopicGroupingAi(setting(env, "grouping", "endpoint", "https://api.openai.com/v1/chat/completions", true),
                        setting(env, "grouping", "model", "", true), setting(env, "grouping", "api-key", "", true),
                        Integer.parseInt(setting(env, "grouping", "timeout-ms", "15000", true)), mapper,
                        price(env, "grouping", "input", true), price(env, "grouping", "output", true),
                        OpenAiPatternExtractor.defaultTransport(HttpClient.newHttpClient()));
            }
            default -> throw new IllegalArgumentException("Unsupported topic-grouping provider");
        };
    }

    private static void requireProfile(Environment env, boolean fake) {
        if (env.matchesProfiles("staging | prod") || !env.matchesProfiles(fake ? "local | test" : "local"))
            throw new IllegalStateException("Pattern providers are restricted to synthetic local use; fake also supports test");
    }

    private static String setting(Environment env, String role, String name, String fallback, boolean legacy) {
        String value = env.getProperty("mylog.patterns." + role + "." + name);
        if (value == null) value = env.getProperty(("MYLOG_PATTERNS_" + role + "_" + name).toUpperCase(java.util.Locale.ROOT).replace('-', '_'));
        return value != null ? value : legacy ? env.getProperty("mylog.patterns.ai." + name, fallback) : fallback;
    }

    private static BigDecimal price(Environment env, String role, String side, boolean legacy) {
        return new BigDecimal(setting(env, role, side + "-usd-per-million", "0", legacy));
    }
}

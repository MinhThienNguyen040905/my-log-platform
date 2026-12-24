package com.mylog.analysis.infrastructure;

import com.mylog.analysis.application.PatternExtractor;
import com.mylog.analysis.application.TopicGroupingAi;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.test.util.ReflectionTestUtils;
import tools.jackson.databind.ObjectMapper;

import static org.assertj.core.api.Assertions.assertThat;

class PatternExtractorConfigurationTest {
    final ApplicationContextRunner runner = new ApplicationContextRunner()
            .withUserConfiguration(PatternExtractorConfiguration.class).withBean(ObjectMapper.class, ObjectMapper::new)
            .withPropertyValues("mylog.identity.enabled=true");

    @Test void legacyFakeConfigurationStillCreatesBothRoles() {
        runner.withPropertyValues("spring.profiles.active=test", "mylog.patterns.extractor=fake").run(c -> {
            assertThat(c).hasSingleBean(PatternExtractor.class).hasSingleBean(TopicGroupingAi.class);
            assertThat(c.getBean(PatternExtractor.class)).isInstanceOf(FakePatternExtractor.class);
            assertThat(c.getBean(TopicGroupingAi.class)).isInstanceOf(FakeTopicGroupingAi.class);
        });
    }

    @Test void geminiReaderAndGptGroupingUseDifferentCredentialsAndModels() {
        configured().run(c -> {
            assertThat(c).hasNotFailed();
            var reader = c.getBean(PatternExtractor.class); var grouping = c.getBean(TopicGroupingAi.class);
            assertThat(reader).isInstanceOf(GeminiPatternExtractor.class);
            assertThat(grouping).isInstanceOf(OpenAiTopicGroupingAi.class);
            assertThat(ReflectionTestUtils.getField(reader, "key")).isEqualTo("gemini-key");
            assertThat(ReflectionTestUtils.getField(grouping, "apiKey")).isEqualTo("gpt-key");
            assertThat(ReflectionTestUtils.getField(grouping, "model")).isEqualTo("gpt-test");
        });
    }

    @Test void missingGeminiKeyDoesNotFallBackToGptKey() {
        configured().withPropertyValues("mylog.patterns.reader.api-key=").run(c -> assertThat(c).hasFailed());
    }

    @Test void realProvidersRemainDeniedOutsideLocalEvenWhenLocalIsAlsoActive() {
        for (String profile : new String[]{"test", "local,staging", "local,prod"})
            configured().withPropertyValues("spring.profiles.active=" + profile).run(c -> assertThat(c).hasFailed());
    }

    @Test void disabledByDefaultAndEachRoleCanBeDisabledIndependently() {
        runner.run(c -> assertThat(c).doesNotHaveBean(PatternExtractor.class).doesNotHaveBean(TopicGroupingAi.class));
        runner.withPropertyValues("spring.profiles.active=test", "mylog.patterns.reader.provider=fake",
                "mylog.patterns.grouping.provider=none").run(c ->
                assertThat(c).hasSingleBean(PatternExtractor.class).doesNotHaveBean(TopicGroupingAi.class));
    }

    private ApplicationContextRunner configured() {
        return runner.withPropertyValues("spring.profiles.active=local", "mylog.patterns.reader.provider=gemini",
                "mylog.patterns.reader.api-key=gemini-key", "mylog.patterns.grouping.provider=openai",
                "mylog.patterns.ai.endpoint=https://gateway.example.test/v1/chat/completions",
                "mylog.patterns.ai.model=gpt-test", "mylog.patterns.ai.api-key=gpt-key");
    }
}

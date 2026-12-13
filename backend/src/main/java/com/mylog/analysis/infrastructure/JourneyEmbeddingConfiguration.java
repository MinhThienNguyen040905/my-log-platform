package com.mylog.analysis.infrastructure;

import com.mylog.analysis.application.TopicEmbedder;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnExpression;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.env.Environment;
import tools.jackson.databind.ObjectMapper;

/**
 * Journey topic embedding ({@code mylog.journey.embedding.provider}): {@code none} (default, no bean; grouping
 * then asks the provider against recent groups and skips merging), {@code fake} (bag of words, local/test only)
 * or {@code ollama} (bge-m3 in the internal network, {@code mylog.journey.embedding.endpoint} / {@code model}).
 */
@Configuration(proxyBeanMethods = false)
@ConditionalOnExpression("'${mylog.identity.enabled:false}' == 'true' and '${mylog.journey.embedding.provider:none}' != 'none'")
class JourneyEmbeddingConfiguration {
    @Bean
    TopicEmbedder topicEmbedder(Environment env,
                                @Value("${mylog.journey.embedding.provider}") String provider,
                                @Value("${mylog.journey.embedding.endpoint:}") String endpoint,
                                @Value("${mylog.journey.embedding.model:bge-m3}") String model,
                                @Value("${mylog.journey.embedding.timeout-ms:60000}") int timeoutMs,
                                ObjectMapper mapper) {
        return switch (provider) {
            case "fake" -> {
                if (env.matchesProfiles("staging | prod") || !env.matchesProfiles("local | test"))
                    throw new IllegalStateException("The fake topic embedder is for local/test profiles only");
                yield new FakeTopicEmbedder();
            }
            case "ollama" -> new OllamaTopicEmbedder(endpoint, model, timeoutMs, mapper);
            default -> throw new IllegalArgumentException("Unsupported journey embedding provider");
        };
    }
}

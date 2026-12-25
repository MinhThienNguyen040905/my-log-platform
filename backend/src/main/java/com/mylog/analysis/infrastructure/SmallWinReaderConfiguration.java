package com.mylog.analysis.infrastructure;

import com.mylog.analysis.application.SmallWinReader;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnExpression;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.env.Environment;
import tools.jackson.databind.ObjectMapper;

import java.math.BigDecimal;
import java.net.http.HttpClient;

/** Off unless a provider is named. Until safety policy and provider are approved it only runs locally on synthetic data. */
@Configuration(proxyBeanMethods = false)
@ConditionalOnExpression("'${mylog.identity.enabled:false}' == 'true' and '${mylog.small-wins.reader.provider:none}' != 'none'")
class SmallWinReaderConfiguration {
    @Bean
    SmallWinReader smallWinReader(Environment env, ObjectMapper mapper,
                                  @Value("${mylog.small-wins.reader.provider}") String provider,
                                  @Value("${mylog.small-wins.reader.endpoint:}") String endpoint,
                                  @Value("${mylog.small-wins.reader.model:}") String model,
                                  @Value("${mylog.small-wins.reader.api-key:}") String apiKey,
                                  @Value("${mylog.small-wins.reader.timeout-ms:20000}") int timeoutMs,
                                  @Value("${mylog.small-wins.reader.input-usd-per-million:0}") BigDecimal inputPrice,
                                  @Value("${mylog.small-wins.reader.output-usd-per-million:0}") BigDecimal outputPrice) {
        boolean fake = "fake".equals(provider);
        if (!fake && !"openai".equals(provider)) throw new IllegalArgumentException("Unsupported small-win reader");
        if (env.matchesProfiles("staging | prod") || !env.matchesProfiles(fake ? "local | test" : "local"))
            throw new IllegalStateException("Small-win readers are restricted to synthetic local use; fake also supports test");
        return fake ? new FakeSmallWinReader() : new OpenAiSmallWinReader(endpoint, model, apiKey, timeoutMs, mapper,
                inputPrice, outputPrice, OpenAiPatternExtractor.defaultTransport(HttpClient.newHttpClient()));
    }
}

package com.mylog.analysis.infrastructure;

import com.mylog.analysis.application.EmotionClassifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/** Empty URL keeps provider emotions (spec 05 §5); a set URL switches emotions to the internal service. */
@Configuration(proxyBeanMethods = false)
class EmotionClassifierConfiguration {
    @Bean
    @ConditionalOnMissingBean(EmotionClassifier.class)
    EmotionClassifier emotionClassifier(@Value("${mylog.analysis.emotion-classifier.url:}") String url,
                                        @Value("${mylog.analysis.emotion-classifier.token:}") String token,
                                        @Value("${mylog.analysis.emotion-classifier.timeout-ms:3000}") int timeoutMs) {
        if (url.isBlank()) return EmotionClassifier.DISABLED;
        return new HttpEmotionClassifier(url, token, timeoutMs);
    }
}

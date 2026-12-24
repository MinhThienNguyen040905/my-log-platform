package com.mylog.admin.infrastructure;

import com.mylog.admin.application.AdminUsageService;
import com.mylog.admin.application.ApiUsageRecorder;
import com.mylog.platform.security.CurrentUserProvider;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

/** Feeds the usage counters from finished API requests and removes counters past their retention. */
@Configuration(proxyBeanMethods = false)
@ConditionalOnProperty(prefix = "mylog.identity", name = "enabled", havingValue = "true")
@ConditionalOnWebApplication(type = ConditionalOnWebApplication.Type.SERVLET)
class ApiUsageConfiguration implements WebMvcConfigurer {
    private final ApiUsageRecorder recorder;
    private final AdminUsageService usage;
    private final CurrentUserProvider current;
    private final String appProfile;
    ApiUsageConfiguration(ApiUsageRecorder recorder, AdminUsageService usage, CurrentUserProvider current,
                          @Value("${mylog.app-profile:all}") String appProfile) {
        this.recorder = recorder; this.usage = usage; this.current = current; this.appProfile = appProfile;
    }

    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(new HandlerInterceptor() {
            @Override
            public void afterCompletion(HttpServletRequest request, HttpServletResponse response, Object handler,
                                        Exception unhandled) {
                int status = unhandled == null ? response.getStatus() : 500;
                current.findCurrent().ifPresent(user -> recorder.record(user.userId(), status));
            }
        }).addPathPatterns("/api/v1/**");
    }

    @Scheduled(cron = "0 50 3 * * *", zone = "UTC")
    void purge() { if (!"api".equals(appProfile)) usage.purgeExpired(); }
}

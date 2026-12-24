package com.mylog.reporting.api;

import com.mylog.identity.application.IdentityService;
import com.mylog.insight.application.DailyAggregateSource;
import com.mylog.insight.application.InsightService;
import com.mylog.insight.application.NarrativeRewriter;
import com.mylog.journal.application.JournalService;
import com.mylog.platform.security.CurrentUser;
import com.mylog.platform.security.CurrentUserProvider;
import com.mylog.platform.web.ApiProblemFactory;
import com.mylog.platform.web.GlobalExceptionHandler;
import com.mylog.reporting.application.ReportService;
import com.mylog.reporting.application.ReportStore;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.time.Clock;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

class ReportAvailabilityHttpTest {
    @Test void disabledEndpointsReturn503WithoutEnqueueAndAvailabilityRequiresAUser() throws Exception {
        var store = mock(ReportStore.class);
        var service = new ReportService(store, mock(DailyAggregateSource.class), mock(InsightService.class),
                mock(NarrativeRewriter.class), mock(JournalService.class), Clock.systemUTC(), true, false);
        var user = UUID.randomUUID();
        var identity = mock(IdentityService.class);
        CurrentUserProvider current = () -> Optional.of(new CurrentUser(user, Set.of()));
        var mvc = MockMvcBuilders.standaloneSetup(new ReportController(service, current, identity))
                .setControllerAdvice(new GlobalExceptionHandler(new ApiProblemFactory(Clock.systemUTC()))).build();
        mvc.perform(get("/api/v1/reports/availability"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.enabled").value(false));
        mvc.perform(post("/api/v1/reports").contentType("application/json").content("{\"type\":\"WEEKLY\"}"))
                .andExpect(status().isServiceUnavailable()).andExpect(jsonPath("$.code").value("REPORTS_UNAVAILABLE"));
        mvc.perform(post("/api/v1/reports/" + UUID.randomUUID() + ":regenerate"))
                .andExpect(status().isServiceUnavailable()).andExpect(jsonPath("$.code").value("REPORTS_UNAVAILABLE"));
        verifyNoInteractions(store, identity);

        CurrentUserProvider anonymous = Optional::empty;
        var unauthenticated = MockMvcBuilders.standaloneSetup(new ReportController(service, anonymous, mock(IdentityService.class)))
                .setControllerAdvice(new GlobalExceptionHandler(new ApiProblemFactory(Clock.systemUTC()))).build();
        unauthenticated.perform(get("/api/v1/reports/availability")).andExpect(status().isUnauthorized());
    }
}

package com.mylog.insight.api;

import com.mylog.identity.application.IdentityService;
import com.mylog.insight.api.response.DevJourneyRunResponse;
import com.mylog.insight.application.DailyAggregateSource;
import com.mylog.insight.application.JourneyNightlyService;
import com.mylog.platform.security.CurrentUserProvider;
import io.swagger.v3.oas.annotations.Hidden;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Profile;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;

/**
 * Local-only: runs the nightly journey job (spec/15 §7.4) for the current user right away, for {@code date}
 * (default: today in the user's time zone). Unlike the nightly job, grouping runs whatever the weekday, so a
 * developer sees cards without waiting for the user's grouping day.
 */
@RestController
@Hidden
@RequestMapping("/api/v1/dev")
@Profile("local & !staging & !prod")
@ConditionalOnProperty(prefix = "mylog.identity", name = "enabled", havingValue = "true")
class DevJourneyController {
    private final JourneyNightlyService nightly;
    private final DailyAggregateSource source;
    private final CurrentUserProvider current;
    private final IdentityService identity;
    private final Clock clock;

    DevJourneyController(JourneyNightlyService nightly, DailyAggregateSource source, CurrentUserProvider current,
                         IdentityService identity, Clock clock) {
        this.nightly = nightly; this.source = source; this.current = current; this.identity = identity; this.clock = clock;
    }

    @PostMapping("/journey:run")
    DevJourneyRunResponse run(@RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date) {
        var userId = current.requireCurrent().userId();
        // Each run may make up to 40 reading calls plus grouping and FADED calls.
        identity.checkWriteQuota(userId, "journey-run", 20, 3600);
        LocalDate day = date != null ? date : LocalDate.now(clock.withZone(ZoneId.of(source.timezone(userId))));
        return DevJourneyRunResponse.from(nightly.run(userId, day, true));
    }
}

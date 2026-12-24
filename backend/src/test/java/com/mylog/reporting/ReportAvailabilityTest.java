package com.mylog.reporting;

import com.mylog.insight.application.DailyAggregateSource;
import com.mylog.insight.application.InsightService;
import com.mylog.insight.application.NarrativeRewriter;
import com.mylog.journal.application.JournalService;
import com.mylog.platform.web.ErrorCode;
import com.mylog.reporting.application.ReportService;
import com.mylog.reporting.application.ReportStore;
import com.mylog.reporting.application.ReportsUnavailableException;
import org.junit.jupiter.api.Test;

import java.time.Clock;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class ReportAvailabilityTest {
    @Test void disabledGenerationCannotEnqueueOrUseRegenerationAllowanceButStillListsSavedReports() {
        var store = mock(ReportStore.class);
        var metrics = mock(DailyAggregateSource.class);
        var service = new ReportService(store, metrics, mock(InsightService.class), mock(NarrativeRewriter.class),
                mock(JournalService.class), Clock.systemUTC(), true, false);
        var user = UUID.randomUUID();
        assertFalse(service.generationEnabled());
        var error = assertThrows(ReportsUnavailableException.class, () -> service.requestLatest(user, "WEEKLY"));
        assertEquals(ErrorCode.REPORTS_UNAVAILABLE, error.errorCode());
        assertEquals(503, error.errorCode().status().value());
        assertThrows(ReportsUnavailableException.class, () -> service.regenerate(user, UUID.randomUUID()));
        verifyNoInteractions(store, metrics);
        service.list(user, "WEEKLY", null, 20);
        verify(store).list(user, "WEEKLY", null, 20);
        verifyNoMoreInteractions(store);
    }
}

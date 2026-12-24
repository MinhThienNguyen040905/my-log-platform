package com.mylog.analysis;

import com.mylog.analysis.application.*;
import com.mylog.journal.application.JournalAnalysisAccess;
import com.mylog.user.application.UserProfileUseCase;
import com.mylog.user.application.query.ConsentView;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.support.StaticListableBeanFactory;

import java.time.*;
import java.util.*;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class JourneyReaderFailureTest {
    @Test void stopsAtFirstProviderFailureRecordsUsageAndLeavesEntriesPending() {
        var extractor = mock(PatternExtractor.class);
        var store = mock(PatternSignalStore.class);
        var journal = mock(JournalAnalysisAccess.class);
        var users = mock(UserProfileUseCase.class);
        var beans = new StaticListableBeanFactory(); beans.addBean("reader", extractor);
        var reader = new JourneyReadService(beans.getBeanProvider(PatternExtractor.class), store, journal, users, Clock.systemUTC());
        UUID user = UUID.randomUUID(), first = UUID.randomUUID(), second = UUID.randomUUID();
        LocalDate date = LocalDate.of(2026, 12, 16);
        when(users.isConsentGranted(user, "AI_PROCESSING")).thenReturn(true);
        when(users.consents(user)).thenReturn(List.of(new ConsentView("THINKING_PATTERNS", "jr-v1", true, Instant.now())));
        when(store.pendingForReading(eq(user), any(), eq(date), anyString(), eq(true), anyInt())).thenReturn(List.of(
                new PatternSignalStore.Candidate(first, 1, date), new PatternSignalStore.Candidate(second, 1, date)));
        when(journal.loadForPatterns(user, first, 1)).thenReturn(new JournalAnalysisAccess.Input(user, first, 1, "", "Sáng nay họp nhóm."));
        when(extractor.read(any(), any())).thenReturn(PatternExtractor.Result.failed("gemini", "m", "v"));
        var result = reader.readRecent(user, date, 5);
        assertEquals("READER_FAILED", result.status()); assertEquals(1, result.failed()); assertTrue(result.more());
        verify(extractor, times(1)).read(any(), any());
        verify(store).recordUsage(any(), any(), anyLong(), any());
        verify(store, never()).saveReading(any(), any(), any(), any(), any(), any(), any());
        verify(journal, never()).loadForPatterns(user, second, 1);
    }
}

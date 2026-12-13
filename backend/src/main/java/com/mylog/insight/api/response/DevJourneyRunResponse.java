package com.mylog.insight.api.response;

import com.mylog.insight.application.JourneyNightlyService;

/** Outcome of a local journey run: step statuses and counts only, never text. */
public record DevJourneyRunResponse(String status, String reading, int entriesRead, String grouping, String cards,
                                    int cardsCreated, int topicSignalsPurged) {
    public static DevJourneyRunResponse from(JourneyNightlyService.Summary s) {
        return new DevJourneyRunResponse(s.status(), s.reading(), s.entriesRead(), s.grouping(), s.cards(),
                s.cardsCreated(), s.topicSignalsPurged());
    }
}

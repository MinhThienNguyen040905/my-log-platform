package com.mylog.keepsake.api.response;

import com.mylog.keepsake.application.query.WinView;

import java.time.LocalDate;
import java.util.UUID;

public record WinResponse(UUID id, String text, LocalDate occurredOn, UUID journalEntryId, long version, String source) {
    public static WinResponse from(WinView view) {
        return new WinResponse(view.id(), view.text(), view.occurredOn(), view.journalEntryId(), view.version(),
                view.source());
    }
}

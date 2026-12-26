package com.mylog.identity.application;

import java.time.Instant;

public interface VerificationDelivery {
    void send(String email, String token, String code);
    default void sendPasswordChangedAlert(String email, Instant changedAt) {}
    default void sendPasswordReset(String email, String token, String code) {}
    default void sendAdminMfaAlert(String email, AdminMfaChangedEvent.Change change, Instant at) {}
    default void sendOAuthAccountNotice(String email) {}
    default void sendAccountDeletionScheduled(String email, String scheduledFor) {}
    default void sendAccountDeleted(String email) {}
}

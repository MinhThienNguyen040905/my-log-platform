package com.mylog.identity.application;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

/** A failed email never affects the deletion; the address is not logged. */
@Component
@ConditionalOnProperty(prefix = "mylog.identity", name = "enabled", havingValue = "true")
class AccountDeletionMailListener {
    private static final Logger log = LoggerFactory.getLogger(AccountDeletionMailListener.class);
    private final VerificationDelivery delivery;

    AccountDeletionMailListener(VerificationDelivery delivery) { this.delivery = delivery; }

    @Async
    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    public void onDeletion(AccountDeletionMailEvent event) {
        try {
            if (event.scheduledFor() == null) delivery.sendAccountDeleted(event.email());
            else delivery.sendAccountDeletionScheduled(event.email(), event.scheduledFor());
        } catch (Exception e) { log.error("Failed to send account deletion email: {}", e.getClass().getSimpleName()); }
    }
}

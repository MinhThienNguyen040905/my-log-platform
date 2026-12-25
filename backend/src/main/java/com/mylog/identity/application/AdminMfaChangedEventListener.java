package com.mylog.identity.application;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

@Component
@ConditionalOnProperty(prefix = "mylog.identity", name = "enabled", havingValue = "true")
class AdminMfaChangedEventListener {
    private static final Logger log = LoggerFactory.getLogger(AdminMfaChangedEventListener.class);
    private final VerificationDelivery delivery;

    AdminMfaChangedEventListener(VerificationDelivery delivery) { this.delivery = delivery; }

    @Async
    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    public void onChange(AdminMfaChangedEvent event) {
        try { delivery.sendAdminMfaAlert(event.email(), event.change(), event.at()); }
        catch (Exception e) { log.error("Failed to send admin MFA alert to user={}", event.userId(), e); }
    }
}

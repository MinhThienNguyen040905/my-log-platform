package com.mylog.keepsake.infrastructure.persistence.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

@Entity
@Table(name = "future_letters")
public class FutureLetter {
    @Id public UUID id;
    @Column(name = "user_id", nullable = false) public UUID userId;
    @Column(name = "encrypted_title") public byte[] encryptedTitle;
    @Column(name = "title_iv") public byte[] titleIv;
    @Column(name = "title_wrapped_key") public byte[] titleWrappedKey;
    @Column(name = "title_key_version") public String titleKeyVersion;
    @Column(name = "encrypted_body", nullable = false) public byte[] encryptedBody;
    @Column(name = "body_iv", nullable = false) public byte[] bodyIv;
    @Column(name = "body_wrapped_key", nullable = false) public byte[] bodyWrappedKey;
    @Column(name = "body_key_version", nullable = false) public String bodyKeyVersion;
    @Column(name = "open_on") public LocalDate openOn;
    @Column(name = "opened_at") public Instant openedAt;
    @Column(name = "due_card_dismissed", nullable = false) public boolean dueCardDismissed;
    @Column(name = "created_at", nullable = false) public Instant createdAt;
    @Column(name = "updated_at", nullable = false) public Instant updatedAt;
    @Column(name = "row_version", nullable = false) public long rowVersion;
}

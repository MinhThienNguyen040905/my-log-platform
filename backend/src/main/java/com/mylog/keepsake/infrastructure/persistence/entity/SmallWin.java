package com.mylog.keepsake.infrastructure.persistence.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

@Entity
@Table(name = "small_wins")
public class SmallWin {
    @Id public UUID id;
    @Column(name = "user_id", nullable = false) public UUID userId;
    @Column(name = "encrypted_text", nullable = false) public byte[] encryptedText;
    @Column(name = "text_iv", nullable = false) public byte[] textIv;
    @Column(name = "text_wrapped_key", nullable = false) public byte[] textWrappedKey;
    @Column(name = "text_key_version", nullable = false) public String textKeyVersion;
    @Column(name = "occurred_on", nullable = false) public LocalDate occurredOn;
    @Column(name = "journal_entry_id") public UUID journalEntryId;
    @Column(name = "created_at", nullable = false) public Instant createdAt;
    @Column(name = "updated_at", nullable = false) public Instant updatedAt;
    @Column(nullable = false) public String source;
    @Column(name = "source_version") public Integer sourceVersion;
    @Column(name = "row_version", nullable = false) public long rowVersion;
}

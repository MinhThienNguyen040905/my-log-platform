package com.mylog.keepsake.infrastructure.persistence.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "keepsake_settings")
public class KeepsakeSettings {
    @Id @Column(name = "user_id") public UUID userId;
    @Column(name = "letter_due_card", nullable = false) public boolean letterDueCard;
    @Column(name = "encrypted_motivation") public byte[] encryptedMotivation;
    @Column(name = "motivation_iv") public byte[] motivationIv;
    @Column(name = "motivation_wrapped_key") public byte[] motivationWrappedKey;
    @Column(name = "motivation_key_version") public String motivationKeyVersion;
    @Column(name = "motivation_version", nullable = false) public long motivationVersion;
    @Column(name = "updated_at", nullable = false) public Instant updatedAt;
}

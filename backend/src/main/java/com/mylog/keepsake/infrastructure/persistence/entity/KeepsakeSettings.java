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
    @Column(name = "updated_at", nullable = false) public Instant updatedAt;
}

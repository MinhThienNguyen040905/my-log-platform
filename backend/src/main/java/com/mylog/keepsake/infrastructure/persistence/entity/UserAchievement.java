package com.mylog.keepsake.infrastructure.persistence.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.IdClass;
import jakarta.persistence.Table;

import java.io.Serializable;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

@Entity
@Table(name = "user_achievements")
@IdClass(UserAchievement.Key.class)
public class UserAchievement {
    public record Key(UUID userId, String code) implements Serializable {}

    @Id @Column(name = "user_id") public UUID userId;
    @Id public String code;
    @Column(name = "earned_on", nullable = false) public LocalDate earnedOn;
    @Column(name = "created_at", nullable = false) public Instant createdAt;
}

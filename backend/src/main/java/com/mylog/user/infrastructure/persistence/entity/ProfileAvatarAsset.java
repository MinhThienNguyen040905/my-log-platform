package com.mylog.user.infrastructure.persistence.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "profile_avatar_assets")
public class ProfileAvatarAsset {
    @Id public UUID id;
    @Column(name = "user_id") public UUID userId;
    @Column(name = "public_id", nullable = false, length = 255) public String publicId;
    @Column(nullable = false, length = 24) public String state;
    @Column(nullable = false) public int attempts;
    @Column(name = "available_at", nullable = false) public Instant availableAt;
    @Column(name = "created_at", nullable = false) public Instant createdAt;
    @Column(name = "updated_at", nullable = false) public Instant updatedAt;
}

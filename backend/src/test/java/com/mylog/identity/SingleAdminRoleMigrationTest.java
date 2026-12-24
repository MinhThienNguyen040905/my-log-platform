package com.mylog.identity;

import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;

/** V30 on a database that already has holders of the old admin roles. */
@Testcontainers(disabledWithoutDocker = true)
class SingleAdminRoleMigrationTest {
    @Container
    static final PostgreSQLContainer POSTGRES = new PostgreSQLContainer(
            DockerImageName.parse("pgvector/pgvector:pg17").asCompatibleSubstituteFor("postgres"));

    @Test void onlySystemAdminHoldersBecomeAdmin() {
        var dataSource = new DriverManagerDataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword());
        var jdbc = new JdbcTemplate(dataSource);
        migrate(dataSource, "29");
        var expiry = Timestamp.from(Instant.parse("2027-01-31T00:00:00Z"));
        UUID system = user(jdbc), support = user(jdbc), both = user(jdbc);
        for (UUID id : List.of(system, support, both)) assign(jdbc, id, "USER", null);
        assign(jdbc, system, "SYSTEM_ADMIN", expiry);
        for (String code : List.of("CONTENT_EDITOR", "CONTENT_APPROVER", "SAFETY_ADMIN", "SUPPORT_AGENT", "AUDITOR"))
            assign(jdbc, support, code, null);
        assign(jdbc, both, "SYSTEM_ADMIN", null);
        assign(jdbc, both, "AUDITOR", null);

        migrate(dataSource, "30");

        assertEquals(List.of("ADMIN", "USER"), jdbc.queryForList("select code from roles order by code", String.class));
        assertEquals(List.of("ADMIN", "USER"), rolesOf(jdbc, system));
        assertEquals(List.of("USER"), rolesOf(jdbc, support));
        assertEquals(List.of("ADMIN", "USER"), rolesOf(jdbc, both));
        assertEquals(expiry, jdbc.queryForObject("select ur.expires_at from user_roles ur join roles r on r.id=ur.role_id"
                + " where ur.user_id=? and r.code='ADMIN'", Timestamp.class, system));
        assertEquals(List.of("admin:dashboard", "audit:read", "feedback:manage", "feedback:read", "jobs:read", "jobs:retry",
                        "knowledge:review", "knowledge:write", "safety:manage", "usage:read", "users:manage-plan",
                        "users:read-metadata", "users:suspend"),
                jdbc.queryForList("select p.code from permissions p join role_permissions rp on rp.permission_id=p.id"
                        + " join roles r on r.id=rp.role_id where r.code='ADMIN' order by p.code collate \"C\"", String.class));
        assertEquals(0, jdbc.queryForObject("select count(*) from role_permissions rp join roles r on r.id=rp.role_id"
                + " where r.code='USER'", Integer.class));
    }

    private static void migrate(DriverManagerDataSource dataSource, String target) {
        Flyway.configure().dataSource(dataSource).locations("classpath:db/migration").target(target).load().migrate();
    }
    private static UUID user(JdbcTemplate jdbc) {
        UUID id = UUID.randomUUID();
        byte[] synthetic = id.toString().getBytes(java.nio.charset.StandardCharsets.US_ASCII);
        jdbc.update("""
                insert into users(id,email_lookup_hash,encrypted_email,email_iv,email_wrapped_key,email_key_version,
                    password_hash,auth_provider,status,created_at,updated_at)
                values (?,?,?,?,?,'test','test','LOCAL','ACTIVE',now(),now())
                """, id, synthetic, synthetic, synthetic, synthetic);
        return id;
    }
    private static void assign(JdbcTemplate jdbc, UUID user, String code, Timestamp expiresAt) {
        assertEquals(1, jdbc.update("insert into user_roles(user_id,role_id,assigned_at,expires_at)"
                + " select ?,id,now(),? from roles where code=?", user, expiresAt, code));
    }
    private static List<String> rolesOf(JdbcTemplate jdbc, UUID user) {
        return jdbc.queryForList("select r.code from user_roles ur join roles r on r.id=ur.role_id where ur.user_id=? order by r.code",
                String.class, user);
    }
}

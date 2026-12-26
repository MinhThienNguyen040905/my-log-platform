package com.mylog.platform.crypto;

import java.security.MessageDigest;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.UUID;

/**
 * Moves every encrypted value and keyed hash from one key set to another in a single transaction
 * (backend/docs/KEY_ROTATION.md). Payloads stay as they are: only their data key is wrapped again (ADR-0002).
 * Messages name tables and columns, never values.
 */
final class KeyRotation {
    private static final int BATCH = 200;

    /** What the keyed hash next to an encrypted value is made of. */
    @FunctionalInterface
    private interface HashInput { String of(UUID owner, String plaintext); }

    private record Field(String table, String owner, String row, String ciphertext, String iv, String wrappedKey,
                         String keyVersion, String context, String hash, HashInput hashInput) {
        static Field of(String table, String name, String context) { return of(table, "user_id", "id", name, context); }
        static Field of(String table, String owner, String row, String name, String context) {
            return new Field(table, owner, row, "encrypted_" + name, name + "_iv", name + "_wrapped_key",
                    name + "_key_version", context, null, null);
        }
        Field hashed(String column, HashInput input) {
            return new Field(table, owner, row, ciphertext, iv, wrappedKey, keyVersion, context, column, input);
        }
        String name() { return table + "." + ciphertext; }
    }

    /** A hash of the owner's id alone. Rows whose owner is gone keep the old value: nothing can recompute it. */
    private record OwnerHash(String table, String column, String prefix) {}

    private static final List<Field> FIELDS = List.of(
            Field.of("users", "id", "id", "email", "users.email").hashed("email_lookup_hash", (owner, email) -> email),
            Field.of("user_profiles", "user_id", "user_id", "profile", "user_profiles.profile"),
            new Field("admin_mfa", "user_id", "user_id", "secret_ciphertext", "secret_iv", "secret_wrapped_key",
                    "secret_key_version", "admin_mfa.secret", null, null),
            new Field("admin_mfa", "user_id", "user_id", "pending_ciphertext", "pending_iv", "pending_wrapped_key",
                    "pending_key_version", "admin_mfa.secret", null, null),
            new Field("journal_entries", "user_id", "id", "encrypted_payload", "payload_iv", "wrapped_data_key",
                    "encryption_key_version", "journal_entries.payload", null, null),
            Field.of("journal_tags", "name", "journal_tags.name").hashed("name_lookup_hash",
                    (owner, name) -> "journal-tag:" + owner + ":" + name.toLowerCase(Locale.ROOT)),
            Field.of("daily_checkins", "note", "daily_checkins.note"),
            new Field("ai_analyses", "user_id", "id", "encrypted_output", "output_iv", "wrapped_data_key",
                    "encryption_key_version", "ai_analyses.output", null, null),
            Field.of("entry_pattern_signals", "quote", "entry_pattern_signals.quote"),
            Field.of("entry_topic_signals", "subject", "entry_topic_signals.subject").hashed("subject_hmac",
                    (owner, subject) -> "topic:" + owner + ":" + subject),
            Field.of("entry_topic_signals", "quote", "entry_topic_signals.quote"),
            Field.of("topic_groups", "name", "topic_groups.name"),
            Field.of("topic_group_events", "old_name", "topic_group_events.old_name"),
            Field.of("pattern_recognitions", "narrative", "pattern_recognitions.narrative"),
            Field.of("pattern_recognitions", "topic_label", "pattern_recognitions.topic_label"),
            Field.of("insights", "narrative", "insights.narrative"),
            Field.of("reports", "narrative", "reports.narrative"),
            Field.of("selfcare_goals", "title", "selfcare-goal-title"),
            Field.of("selfcare_goals", "description", "selfcare-goal-description"),
            Field.of("habits", "title", "selfcare-habit-title"),
            Field.of("future_letters", "title", "future_letters.title"),
            Field.of("future_letters", "body", "future_letters.body"),
            Field.of("small_wins", "text", "small_wins.text"),
            Field.of("keepsake_settings", "user_id", "user_id", "motivation", "keepsake_settings.motivation"),
            Field.of("export_requests", "file", "export_requests.file"),
            Field.of("feedback", "message", "feedback.message"));

    private static final List<OwnerHash> OWNER_HASHES = List.of(
            new OwnerHash("safety_events", "subject_ref", "safety-subject:"),
            new OwnerHash("deletion_requests", "subject_hash", "deleted-user:"));

    /** Hold hashes of secrets the database does not have, so their rows are deleted. Children come first. */
    private static final List<String> DISCARDED = List.of("auth_refresh_history", "auth_sessions", "auth_action_tokens",
            "pending_registrations", "auth_rate_limits", "idempotency_keys", "admin_mfa_recovery_codes");

    /** Columns no code writes yet. A value there means this list is out of date. */
    private static final Map<String, List<String>> UNUSED = Map.of(
            "journal_assets", List.of("encrypted_caption", "caption_iv", "caption_wrapped_key"));

    /** Binary columns that do not depend on any key. */
    private static final Set<String> KEYLESS = Set.of("journal_assets.sha256", "export_requests.file_sha256",
            "knowledge_versions.content_sha256");

    record Report(boolean applied, Map<String, Integer> encrypted, Map<String, Integer> hashes,
                  Map<String, Integer> ownerless, Map<String, Integer> discarded) {}

    private final AesGcmSensitiveDataCipher current;
    private final AesGcmSensitiveDataCipher next;
    private final String nextVersion;

    KeyRotation(AesGcmSensitiveDataCipher current, AesGcmSensitiveDataCipher next, String nextVersion) {
        this.current = current;
        this.next = next;
        this.nextVersion = nextVersion;
    }

    /** Without {@code apply} the transaction is read-only, so the database itself refuses any write. */
    Report run(Connection db, boolean apply) throws SQLException {
        db.setAutoCommit(false);
        try {
            execute(db, apply ? "SET TRANSACTION READ WRITE" : "SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY");
            requireKnownColumns(db);
            if (apply) lock(db);
            Report before = check(db, current, false);
            if (apply) {
                for (Field field : FIELDS) rewrap(db, field);
                for (OwnerHash hash : OWNER_HASHES) rehash(db, hash);
                for (String table : DISCARDED) execute(db, "DELETE FROM " + table);
                Report after = check(db, next, true);
                if (!after.encrypted().equals(before.encrypted()) || !after.hashes().equals(before.hashes()))
                    throw new IllegalStateException("Row counts changed during the rotation");
                commit(db);
            } else {
                db.rollback();
            }
            return new Report(apply, before.encrypted(), before.hashes(), before.ownerless(), before.discarded());
        } catch (SQLException | RuntimeException e) {
            try { db.rollback(); } catch (SQLException lost) { e.addSuppressed(lost); }
            throw e;
        }
    }

    /** The one failure whose outcome is unknown: the database may have saved before the connection was lost. */
    private static void commit(Connection db) throws SQLException {
        try { db.commit(); }
        catch (SQLException e) {
            throw new SQLException("Connection lost while saving. Run the dry run again: if the old keys still open"
                    + " everything, nothing was changed", e);
        }
    }

    /** A new binary column must be added to the lists above before keys can be rotated again. */
    private static void requireKnownColumns(Connection db) throws SQLException {
        var known = new TreeSet<>(KEYLESS);
        for (Field f : FIELDS) {
            known.addAll(List.of(f.table() + "." + f.ciphertext(), f.table() + "." + f.iv(), f.table() + "." + f.wrappedKey()));
            if (f.hash() != null) known.add(f.table() + "." + f.hash());
        }
        for (OwnerHash h : OWNER_HASHES) known.add(h.table() + "." + h.column());
        UNUSED.forEach((table, columns) -> columns.forEach(column -> known.add(table + "." + column)));
        var unknown = new TreeSet<String>();
        var missing = new TreeSet<>(known);
        try (var statement = db.createStatement(); var rows = statement.executeQuery("""
                SELECT c.table_name, c.column_name FROM information_schema.columns c
                JOIN information_schema.tables t USING (table_schema, table_name)
                WHERE c.table_schema = current_schema() AND t.table_type = 'BASE TABLE' AND c.data_type = 'bytea'
                """)) {
            while (rows.next()) {
                String column = rows.getString(1) + "." + rows.getString(2);
                missing.remove(column);
                if (!known.contains(column) && !DISCARDED.contains(rows.getString(1))) unknown.add(column);
            }
        }
        if (!unknown.isEmpty()) throw new IllegalStateException("Columns unknown to the key rotation: " + unknown);
        if (!missing.isEmpty()) throw new IllegalStateException("Columns missing from the database: " + missing);
        for (var entry : UNUSED.entrySet()) {
            String anyValue = "num_nonnulls(" + String.join(", ", entry.getValue()) + ") > 0";
            if (count(db, entry.getKey(), anyValue) > 0)
                throw new IllegalStateException("Values in columns no code writes: " + entry.getKey());
        }
    }

    /** Nobody may write with the old keys while this runs. Gives up quickly when the backend still holds a lock. */
    private static void lock(Connection db) throws SQLException {
        execute(db, "SET LOCAL lock_timeout = '10s'");
        var tables = new TreeSet<>(DISCARDED);
        FIELDS.forEach(field -> tables.add(field.table()));
        OWNER_HASHES.forEach(hash -> tables.add(hash.table()));
        execute(db, "LOCK TABLE " + String.join(", ", tables) + " IN SHARE ROW EXCLUSIVE MODE");
    }

    /** Decrypts every value and recomputes every hash with one key set; any mismatch stops the rotation. */
    private Report check(Connection db, AesGcmSensitiveDataCipher cipher, boolean rotated) throws SQLException {
        var encrypted = new LinkedHashMap<String, Integer>();
        var hashes = new LinkedHashMap<String, Integer>();
        var ownerless = new LinkedHashMap<String, Integer>();
        var discarded = new LinkedHashMap<String, Integer>();
        for (Field field : FIELDS) {
            int count = 0;
            try (var statement = select(db, field); var rows = statement.executeQuery()) {
                while (rows.next()) {
                    Value value = value(rows, field);
                    if (rotated && !nextVersion.equals(value.encrypted().keyVersion())) throw mismatch(field.name());
                    String plaintext = decrypt(cipher, field, value);
                    if (field.hash() != null && !MessageDigest.isEqual(value.hash(),
                            cipher.lookupHash(field.hashInput().of(value.owner(), plaintext))))
                        throw mismatch(field.table() + "." + field.hash());
                    count++;
                }
            }
            if (count != count(db, field.table(), "num_nonnulls(%s, %s, %s, %s) > 0".formatted(
                    field.ciphertext(), field.iv(), field.wrappedKey(), field.keyVersion()))) throw mismatch(field.name());
            encrypted.put(field.name(), count);
            if (field.hash() != null) hashes.put(field.table() + "." + field.hash(), count);
        }
        for (OwnerHash hash : OWNER_HASHES) {
            String name = hash.table() + "." + hash.column();
            int count = 0;
            try (var statement = db.createStatement(); var rows = statement.executeQuery(
                    "SELECT user_id, " + hash.column() + " FROM " + hash.table() + " WHERE user_id IS NOT NULL")) {
                while (rows.next()) {
                    if (!MessageDigest.isEqual(rows.getBytes(2),
                            cipher.lookupHash(hash.prefix() + rows.getObject(1, UUID.class)))) throw mismatch(name);
                    count++;
                }
            }
            hashes.put(name, count);
            ownerless.put(name, count(db, hash.table(), "user_id IS NULL"));
        }
        for (String table : DISCARDED) discarded.put(table, count(db, table, "TRUE"));
        return new Report(rotated, encrypted, hashes, ownerless, discarded);
    }

    private void rewrap(Connection db, Field field) throws SQLException {
        String sql = "UPDATE " + field.table() + " SET " + field.wrappedKey() + " = ?, " + field.keyVersion() + " = ?"
                + (field.hash() == null ? "" : ", " + field.hash() + " = ?") + " WHERE " + field.row() + " = ?";
        try (var statement = select(db, field); var rows = statement.executeQuery(); var update = db.prepareStatement(sql)) {
            int pending = 0;
            while (rows.next()) {
                Value value = value(rows, field);
                int index = 1;
                update.setBytes(index++, current.rewrap(field.context(), value.owner(), value.row(), value.encrypted(), next));
                update.setString(index++, nextVersion);
                if (field.hash() != null) update.setBytes(index++, next.lookupHash(
                        field.hashInput().of(value.owner(), decrypt(current, field, value))));
                update.setObject(index, value.row());
                update.addBatch();
                if (++pending % BATCH == 0) update.executeBatch();
            }
            update.executeBatch();
        }
    }

    private void rehash(Connection db, OwnerHash hash) throws SQLException {
        try (var statement = db.createStatement(); var update = db.prepareStatement(
                "UPDATE " + hash.table() + " SET " + hash.column() + " = ? WHERE user_id = ?");
             var rows = statement.executeQuery("SELECT DISTINCT user_id FROM " + hash.table() + " WHERE user_id IS NOT NULL")) {
            while (rows.next()) {
                UUID owner = rows.getObject(1, UUID.class);
                update.setBytes(1, next.lookupHash(hash.prefix() + owner));
                update.setObject(2, owner);
                update.addBatch();
            }
            update.executeBatch();
        }
    }

    private record Value(UUID owner, UUID row, SensitiveDataCipher.Encrypted encrypted, byte[] hash) {}

    private static PreparedStatement select(Connection db, Field field) throws SQLException {
        var statement = db.prepareStatement("SELECT " + String.join(", ", field.owner(), field.row(), field.ciphertext(),
                field.iv(), field.wrappedKey(), field.keyVersion(), field.hash() == null ? "NULL::bytea" : field.hash())
                + " FROM " + field.table() + " WHERE " + field.ciphertext() + " IS NOT NULL");
        statement.setFetchSize(BATCH);
        return statement;
    }

    private static Value value(ResultSet rows, Field field) throws SQLException {
        var value = new Value(rows.getObject(1, UUID.class), rows.getObject(2, UUID.class), new SensitiveDataCipher.Encrypted(
                rows.getBytes(3), rows.getBytes(4), rows.getBytes(5), rows.getString(6)), rows.getBytes(7));
        if (value.encrypted().iv() == null || value.encrypted().wrappedKey() == null || value.encrypted().keyVersion() == null)
            throw mismatch(field.name());
        return value;
    }

    private static String decrypt(AesGcmSensitiveDataCipher cipher, Field field, Value value) {
        try {
            return cipher.decrypt(field.context(), value.owner(), value.row(), value.encrypted());
        } catch (IllegalStateException e) {
            throw mismatch(field.name());
        }
    }

    private static IllegalStateException mismatch(String column) {
        return new IllegalStateException("A value does not match the configured keys: " + column);
    }

    private static int count(Connection db, String table, String condition) throws SQLException {
        try (var statement = db.createStatement();
             var rows = statement.executeQuery("SELECT count(*) FROM " + table + " WHERE " + condition)) {
            rows.next();
            return rows.getInt(1);
        }
    }

    private static void execute(Connection db, String sql) throws SQLException {
        try (var statement = db.createStatement()) { statement.execute(sql); }
    }
}

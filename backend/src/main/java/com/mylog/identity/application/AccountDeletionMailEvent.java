package com.mylog.identity.application;

/**
 * Tells the owner about their account deletion once the transaction is committed. {@code scheduledFor} is the local
 * date and time of the deletion for a new request, null when the account has just been deleted.
 */
public record AccountDeletionMailEvent(String email, String scheduledFor) {}

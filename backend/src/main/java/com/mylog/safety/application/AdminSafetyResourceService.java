package com.mylog.safety.application;

import com.mylog.platform.id.IdGenerator;
import com.mylog.platform.web.ConflictException;
import com.mylog.platform.web.InvalidRequestException;
import com.mylog.platform.web.ResourceNotFoundException;
import com.mylog.safety.application.AdminSafetyResourceStore.Content;
import com.mylog.safety.application.AdminSafetyResourceStore.Resource;
import com.mylog.safety.application.query.AdminSafetyResourceView;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.net.URI;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Set;
import java.util.UUID;

/** Support resources as the admin manages them (UC-28). Approved ones never change: a new draft replaces them. */
@Service
@ConditionalOnProperty(prefix = "mylog.identity", name = "enabled", havingValue = "true")
public class AdminSafetyResourceService {
    /** The only audience web and mobile ask for. */
    private static final String LOCALE = "vi-VN";
    private static final String COUNTRY = "VN";
    private static final Duration VERIFY_EVERY = Duration.ofDays(180);
    private static final Set<String> STATUSES = Set.of("DRAFT", "APPROVED", "RETIRED");
    private static final Set<String> PHONE_TYPES = Set.of("EMERGENCY", "HOTLINE");
    private static final Set<String> TYPES = Set.of("EMERGENCY", "HOTLINE", "ORGANIZATION", "WEBSITE");
    /** Audit reason when the admin confirmed having compared the contact with the official page. */
    private static final String REVIEW_CONFIRMED = "REVIEW_CONFIRMED";
    private static final String RETIRED_ACTION = "SAFETY_RESOURCE_RETIRED";

    private final AdminSafetyResourceStore store;
    private final IdGenerator ids;
    private final Clock clock;

    public AdminSafetyResourceService(AdminSafetyResourceStore store, IdGenerator ids, Clock clock) {
        this.store = store; this.ids = ids; this.clock = clock;
    }

    @Transactional(readOnly = true)
    public List<AdminSafetyResourceView> list(String status) {
        if (status != null && !STATUSES.contains(status)) throw new InvalidRequestException();
        return store.list(status).stream().map(AdminSafetyResourceService::view).toList();
    }

    @Transactional
    public AdminSafetyResourceView create(UUID actor, Content input, UUID replacesId) {
        Content content = validated(input);
        Instant now = clock.instant();
        String locale = LOCALE; String country = COUNTRY; int version = 1;
        if (replacesId != null) {
            Resource old = require(replacesId);
            requireStatus(old, "APPROVED", "Chỉ thay thế được nguồn đang dùng.");
            if (store.hasPendingReplacement(replacesId))
                throw new ConflictException("Nguồn này đã có bản nháp thay thế.");
            locale = old.locale(); country = old.countryCode(); version = old.version() + 1;
        }
        var draft = new Resource(ids.next(), content, locale, country, "DRAFT", version, replacesId, null, now, now);
        store.add(draft, actor);
        return view(draft);
    }

    @Transactional
    public AdminSafetyResourceView update(UUID id, Content input) {
        Content content = validated(input);
        Resource old = requireDraft(id);
        var next = old.with(content, clock.instant());
        store.update(next);
        return view(next);
    }

    /** Approving a replacement retires the old resource in the same transaction, so users never see a gap. */
    @Transactional
    public AdminSafetyResourceView approve(UUID actor, UUID id, boolean reviewConfirmed) {
        if (!reviewConfirmed) throw new InvalidRequestException();
        Resource draft = requireDraft(id);
        validated(draft.content());
        Instant now = clock.instant();
        if (draft.replacesId() != null) {
            Resource old = require(draft.replacesId());
            if ("APPROVED".equals(old.status())) {
                store.update(old.with("RETIRED", old.verifiedAt(), now));
                store.audit(actor, RETIRED_ACTION, old.id(), "SUPERSEDED", now);
            }
        }
        var next = draft.with("APPROVED", now, now);
        store.approve(next, actor);
        store.audit(actor, "SAFETY_RESOURCE_APPROVED", id, REVIEW_CONFIRMED, now);
        return view(next);
    }

    /** The contact is still right: the next check is due {@link #VERIFY_EVERY} from now. */
    @Transactional
    public AdminSafetyResourceView verify(UUID actor, UUID id, boolean reviewConfirmed) {
        if (!reviewConfirmed) throw new InvalidRequestException();
        Resource old = require(id);
        requireStatus(old, "APPROVED", "Chỉ xác nhận lại được nguồn đang dùng.");
        Instant now = clock.instant();
        var next = old.with("APPROVED", now, now);
        store.update(next);
        store.audit(actor, "SAFETY_RESOURCE_VERIFIED", id, REVIEW_CONFIRMED, now);
        return view(next);
    }

    /** Also cancels a draft. */
    @Transactional
    public AdminSafetyResourceView retire(UUID actor, UUID id, String reasonCode) {
        if (reasonCode == null || !reasonCode.matches("[A-Z0-9_]{3,60}")) throw new InvalidRequestException();
        Resource old = require(id);
        if ("RETIRED".equals(old.status())) throw new ConflictException("Nguồn này đã được rút.");
        Instant now = clock.instant();
        var next = old.with("RETIRED", old.verifiedAt(), now);
        store.update(next);
        store.audit(actor, RETIRED_ACTION, id, reasonCode, now);
        return view(next);
    }

    private Resource require(UUID id) {
        return store.locked(id).orElseThrow(() -> new ResourceNotFoundException("Nguồn hỗ trợ không tồn tại."));
    }
    private Resource requireDraft(UUID id) {
        Resource resource = require(id);
        requireStatus(resource, "DRAFT", "Nguồn này không còn là bản nháp.");
        return resource;
    }
    private static void requireStatus(Resource resource, String status, String detail) {
        if (!status.equals(resource.status())) throw new ConflictException(detail);
    }

    private static Content validated(Content input) {
        String name = trimmed(input.name());
        String contact = trimmed(input.contactValue());
        String description = trimmed(input.description());
        String source = trimmed(input.sourceUrl());
        String type = input.resourceType();
        if (type == null || !TYPES.contains(type) || name == null || name.length() > 200
                || contact != null && contact.length() > 300 || description != null && description.length() > 1000
                || !isHttps(source))
            throw new InvalidRequestException();
        if (contact == null && !"WEBSITE".equals(type)) throw new InvalidRequestException("Cần nhập thông tin liên hệ.");
        if (PHONE_TYPES.contains(type) && !isPhone(contact))
            throw new InvalidRequestException("Loại nguồn này cần một số điện thoại hợp lệ.");
        return new Content(type, name, contact, description, source);
    }
    private static String trimmed(String value) { return value == null || value.isBlank() ? null : value.strip(); }
    private static boolean isPhone(String contact) {
        return contact.replaceAll("[ ().-]", "").matches("\\+?[0-9]{3,15}");
    }
    private static boolean isHttps(String source) {
        if (source == null || source.length() > 2000 || !source.startsWith("https://")) return false;
        try { return URI.create(source).getHost() != null; }
        catch (IllegalArgumentException e) { return false; }
    }

    private static AdminSafetyResourceView view(Resource r) {
        boolean approved = "APPROVED".equals(r.status());
        Content c = r.content();
        return new AdminSafetyResourceView(r.id(), c.resourceType(), c.name(), c.contactValue(), c.description(),
                c.sourceUrl(), r.locale(), r.countryCode(), r.status(), r.version(), r.replacesId(), r.verifiedAt(),
                approved && r.verifiedAt() != null ? r.verifiedAt().plus(VERIFY_EVERY) : null,
                approved && r.verifiedAt() != null && c.sourceUrl() != null && c.sourceUrl().startsWith("https://")
                        && LOCALE.equals(r.locale()) && COUNTRY.equals(r.countryCode()),
                r.createdAt(), r.updatedAt());
    }
}

package com.mylog.identity.application;

import com.mylog.platform.crypto.SensitiveDataCipher;
import com.mylog.platform.web.ConflictException;
import com.mylog.platform.web.InvalidRequestException;
import com.mylog.platform.web.ResourceNotFoundException;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Service
@ConditionalOnProperty(prefix = "mylog.identity", name = "enabled", havingValue = "true")
public class AdminAccountService {
    private final AdminAccountStore store;
    private final SensitiveDataCipher cipher;
    private final Clock clock;
    public AdminAccountService(AdminAccountStore store, SensitiveDataCipher cipher, Clock clock) {
        this.store=store; this.cipher=cipher; this.clock=clock;
    }
    /** The plan in effect now for an account listed by this service. */
    public String effectivePlan(AdminAccountStore.Metadata metadata) {
        return metadata.plan().effectiveTier(clock.instant());
    }
    @Transactional(readOnly = true)
    public List<AdminAccountStore.Metadata> list(UUID before, int limit) {
        if (limit<1 || limit>100) throw new InvalidRequestException();
        return store.list(before,limit);
    }
    @Transactional(readOnly = true)
    public AdminAccountStore.Metadata get(UUID id) {
        return store.get(id).orElseThrow(() -> new ResourceNotFoundException("User không tồn tại."));
    }
    /**
     * The account with exactly this address (UC-24). Every lookup is audited, also one that finds nothing, but never
     * with the address. Empty instead of an exception, so the audit row is kept.
     */
    @Transactional
    public Optional<AdminAccountStore.Metadata> lookup(UUID actor, String email) {
        var found=store.findByEmailHash(cipher.lookupHash(IdentityService.normalizeEmail(email)));
        store.audit(actor,"USER_LOOKED_UP",found.map(AdminAccountStore.Metadata::id).orElse(null),null,clock.instant());
        return found;
    }
    @Transactional(readOnly = true)
    public List<AdminAccountStore.Action> history(UUID target, UUID before, int limit) {
        if (limit<1 || limit>100) throw new InvalidRequestException();
        get(target);
        return store.history(target,before,limit);
    }
    @Transactional
    public AdminAccountStore.Metadata suspend(UUID actor, UUID target, String reasonCode) {
        reason(reasonCode);
        if (actor.equals(target)) throw new ConflictException("Không thể tự đình chỉ tài khoản.");
        if (!store.changeStatus(target,"ACTIVE","SUSPENDED",clock.instant()))
            throw new ConflictException("Tài khoản không ở trạng thái active.");
        store.revokeSessions(target,clock.instant());
        store.audit(actor,"USER_SUSPENDED",target,reasonCode,clock.instant());
        return get(target);
    }
    @Transactional
    public AdminAccountStore.Metadata restore(UUID actor, UUID target, String reasonCode) {
        reason(reasonCode);
        if (!store.changeStatus(target,"SUSPENDED","ACTIVE",clock.instant()))
            throw new ConflictException("Tài khoản không ở trạng thái suspended.");
        store.audit(actor,"USER_RESTORED",target,reasonCode,clock.instant());
        return get(target);
    }
    /** Grants or removes Pro by hand (UC-30). {@code expiresAt} null means Pro without an end date. */
    @Transactional
    public AdminAccountStore.Metadata changePlan(UUID actor, UUID target, String plan, Instant expiresAt, String reasonCode) {
        reason(reasonCode);
        Instant now=clock.instant();
        boolean pro=AccountPlan.PRO.equals(plan);
        if (!pro && !AccountPlan.FREE.equals(plan)) throw new InvalidRequestException("Gói phải là FREE hoặc PRO.");
        if (!pro && expiresAt!=null) throw new InvalidRequestException("Gói FREE không có ngày hết hạn.");
        if (pro && expiresAt!=null && !expiresAt.isAfter(now))
            throw new InvalidRequestException("Ngày hết hạn phải ở tương lai.");
        get(target);
        if (actor.equals(target)) throw new ConflictException("Không thể tự đổi gói của mình.");
        if (!store.changePlan(target,new AccountPlan(plan,pro ? expiresAt : null),now))
            throw new ConflictException("Tài khoản đang bị xóa.");
        store.audit(actor,pro ? "USER_PLAN_SET_PRO" : "USER_PLAN_SET_FREE",target,reasonCode,now);
        return get(target);
    }
    private static void reason(String code) {
        if (code==null || !code.matches("[A-Z0-9_]{3,60}")) throw new InvalidRequestException();
    }
}

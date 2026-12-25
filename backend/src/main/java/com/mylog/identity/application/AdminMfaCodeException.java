package com.mylog.identity.application;

import com.mylog.platform.web.ApplicationException;
import com.mylog.platform.web.ErrorCode;

/** The code was wrong, expired or already used; the answer does not say which. */
public final class AdminMfaCodeException extends ApplicationException {
    AdminMfaCodeException() { super(ErrorCode.VALIDATION_ERROR, "MFA_CODE_INVALID"); }
}

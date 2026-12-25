package com.mylog.identity.application;

import com.mylog.platform.web.ApplicationException;
import com.mylog.platform.web.ErrorCode;

/**
 * A sensitive action was refused: {@code PASSWORD_INCORRECT} or {@code RECENT_LOGIN_REQUIRED}. Mapped to 403 rather
 * than 401 so a wrong password never ends the user's session.
 */
public final class IdentityNotConfirmedException extends ApplicationException {
    IdentityNotConfirmedException(String reason) { super(ErrorCode.FORBIDDEN, reason); }
}

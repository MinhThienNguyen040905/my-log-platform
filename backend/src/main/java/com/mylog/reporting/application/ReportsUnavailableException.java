package com.mylog.reporting.application;

import com.mylog.platform.web.ApplicationException;
import com.mylog.platform.web.ErrorCode;

public final class ReportsUnavailableException extends ApplicationException {
    public ReportsUnavailableException() {
        super(ErrorCode.REPORTS_UNAVAILABLE, "Tạm thời chưa thể tạo bản nhìn lại. Bạn vẫn có thể xem các bản đã lưu.");
    }
}

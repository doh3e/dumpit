package com.dumpit.exception;

import org.springframework.http.HttpStatus;

import java.util.Map;

/** 오류 본문의 timestamp·status·code·error 옆에 details 칸을 덧붙인다. */
public class DetailedApiException extends ApiException {
    private final Map<String, Object> details;

    public DetailedApiException(HttpStatus status, String code, String message, Map<String, Object> details) {
        super(status, code, message);
        this.details = Map.copyOf(details);
    }

    public Map<String, Object> getDetails() {
        return details;
    }
}

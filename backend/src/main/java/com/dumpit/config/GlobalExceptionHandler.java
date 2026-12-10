package com.dumpit.config;

import com.dumpit.exception.ApiException;
import com.dumpit.exception.DetailedApiException;
import com.dumpit.service.AiUsageLimitExceededException;
import com.dumpit.service.GoogleUserUpserter;
import com.dumpit.service.MobileGoogleTokenVerifier;
import io.sentry.Sentry;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.servlet.resource.NoResourceFoundException;

import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

@Slf4j
@RestControllerAdvice
public class GlobalExceptionHandler {

    @ExceptionHandler(ApiException.class)
    public ResponseEntity<Map<String, Object>> handleApiException(ApiException ex) {
        return error(ex.getStatus(), ex.getCode(), ex.getMessage());
    }

    @ExceptionHandler(DetailedApiException.class)
    public ResponseEntity<Map<String, Object>> handleDetailedApiException(DetailedApiException ex) {
        ResponseEntity<Map<String, Object>> response = error(ex.getStatus(), ex.getCode(), ex.getMessage());
        response.getBody().putAll(ex.getDetails());
        return response;
    }

    @ExceptionHandler(AccessDeniedException.class)
    public ResponseEntity<Map<String, Object>> handleAccessDenied(AccessDeniedException ex) {
        return error(HttpStatus.FORBIDDEN, "FORBIDDEN", "접근 권한이 없습니다.");
    }

    @ExceptionHandler(IllegalArgumentException.class)
    public ResponseEntity<Map<String, Object>> handleIllegalArgument(IllegalArgumentException ex) {
        return error(HttpStatus.BAD_REQUEST, "BAD_REQUEST", koreanBadRequestMessage(ex.getMessage()));
    }

    @ExceptionHandler(IllegalStateException.class)
    public ResponseEntity<Map<String, Object>> handleIllegalState(IllegalStateException ex) {
        return error(HttpStatus.BAD_REQUEST, "BAD_REQUEST", koreanBadRequestMessage(ex.getMessage()));
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<Map<String, Object>> handleValidation(MethodArgumentNotValidException ex) {
        String message = ex.getBindingResult().getFieldErrors().stream()
                .map(fe -> friendlyValidationMessage(fe.getField(), fe.getDefaultMessage()))
                .reduce((a, b) -> a + ", " + b)
                .orElse("입력값이 올바르지 않습니다.");
        return error(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR", message);
    }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    public ResponseEntity<Map<String, Object>> handleUnreadable(HttpMessageNotReadableException ex) {
        return error(HttpStatus.BAD_REQUEST, "INVALID_REQUEST_BODY", "요청 본문 형식이 올바르지 않습니다.");
    }

    // 경로/쿼리 파라미터가 enum·UUID 등으로 바인딩되지 못하는 경우(예: DELETE /shop/equip/NOPE) —
    // 앱 전역(@RestControllerAdvice)에 적용되므로 다른 도메인의 잘못된 UUID 경로 파라미터도 함께 400으로 바뀐다.
    @ExceptionHandler(MethodArgumentTypeMismatchException.class)
    public ResponseEntity<Map<String, Object>> handleTypeMismatch(MethodArgumentTypeMismatchException ex) {
        return error(HttpStatus.BAD_REQUEST, "BAD_REQUEST", "요청값이 올바르지 않습니다.");
    }

    @ExceptionHandler(AiUsageLimitExceededException.class)
    public ResponseEntity<Map<String, Object>> handleAiUsageLimit(AiUsageLimitExceededException ex) {
        return error(HttpStatus.TOO_MANY_REQUESTS, "AI_USAGE_LIMIT_EXCEEDED", ex.getMessage());
    }

    @ExceptionHandler(MobileGoogleTokenVerifier.InvalidMobileTokenException.class)
    public ResponseEntity<Map<String, Object>> handleInvalidMobileToken(
            MobileGoogleTokenVerifier.InvalidMobileTokenException ex) {
        return error(HttpStatus.UNAUTHORIZED, "INVALID_GOOGLE_TOKEN",
                "구글 로그인 검증에 실패했습니다. 다시 시도해주세요.");
    }

    // 유예 중 탈퇴 계정 + 복구 의사 없음 — 클라이언트가 "복구하시겠습니까?"를 띄우고
    // allowRestore=true로 재시도하라는 신호. 하위 타입이라 이 핸들러가 우선 매칭된다.
    @ExceptionHandler(GoogleUserUpserter.WithdrawalPendingException.class)
    public ResponseEntity<Map<String, Object>> handleWithdrawalPending(
            GoogleUserUpserter.WithdrawalPendingException ex) {
        return error(HttpStatus.CONFLICT, "WITHDRAWAL_PENDING", "탈퇴 처리가 진행 중인 계정입니다.");
    }

    @ExceptionHandler(GoogleUserUpserter.AccountInactiveException.class)
    public ResponseEntity<Map<String, Object>> handleAccountInactive(
            GoogleUserUpserter.AccountInactiveException ex) {
        return error(HttpStatus.FORBIDDEN, "ACCOUNT_INACTIVE", "사용할 수 없는 계정입니다.");
    }

    // 매핑 없는 경로는 인증 유저 기준 여기까지 내려온다(미인증은 시큐리티가 401로 먼저 끊음) —
    // 핸들러가 없으면 catch-all이 500 + ERROR 로그 + Sentry 전송으로 부풀리므로 404로 고정.
    @ExceptionHandler(NoResourceFoundException.class)
    public ResponseEntity<Map<String, Object>> handleNoResource(NoResourceFoundException ex) {
        return error(HttpStatus.NOT_FOUND, "NOT_FOUND", "요청한 경로를 찾을 수 없습니다.");
    }

    @ExceptionHandler(Exception.class)
    public ResponseEntity<Map<String, Object>> handleGeneral(Exception ex) {
        log.error("Unhandled exception", ex);
        Sentry.captureException(ex);
        return error(HttpStatus.INTERNAL_SERVER_ERROR, "INTERNAL_SERVER_ERROR", "서버 오류가 발생했습니다.");
    }

    private ResponseEntity<Map<String, Object>> error(HttpStatus status, String code, String message) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("timestamp", LocalDateTime.now());
        body.put("status", status.value());
        body.put("code", code);
        body.put("error", message);
        return ResponseEntity.status(status).body(body);
    }

    private String koreanBadRequestMessage(String message) {
        if (message == null || message.isBlank()) return "요청값이 올바르지 않습니다.";
        return switch (message) {
            case "Unauthorized" -> "접근 권한이 없습니다.";
            case "Task not found" -> "태스크를 찾을 수 없습니다.";
            case "Idea not found" -> "아이디어를 찾을 수 없습니다.";
            case "Parent idea not found" -> "상위 아이디어를 찾을 수 없습니다.";
            case "Routine not found" -> "루틴을 찾을 수 없습니다.";
            case "BrainDump not found" -> "브레인덤프를 찾을 수 없습니다.";
            case "Notice not found" -> "공지를 찾을 수 없습니다.";
            case "User not found" -> "사용자를 찾을 수 없습니다.";
            case "Idea cannot be its own parent." -> "아이디어는 자기 자신을 상위 아이디어로 둘 수 없습니다.";
            case "A child idea cannot become this idea's parent." -> "하위 아이디어를 상위 아이디어로 지정할 수 없습니다.";
            case "Child ideas must be deleted first." -> "하위 아이디어를 먼저 삭제해주세요.";
            case "End date cannot be before start date." -> "종료일은 시작일보다 빠를 수 없습니다.";
            case "Weekly routines need at least one day between 1 and 7." -> "주간 루틴은 1~7 사이의 요일을 하나 이상 선택해야 합니다.";
            case "Monthly routines need at least one day between 1 and 31." -> "월간 루틴은 1~31 사이의 날짜를 하나 이상 선택해야 합니다.";
            case "Monthly weekday routines need an ordinal between 1 and 5." -> "월간 요일 루틴은 1~5 사이의 주차를 선택해야 합니다.";
            case "Monthly weekday routines need a day between 1 and 7." -> "월간 요일 루틴은 1~7 사이의 요일을 선택해야 합니다.";
            case "Nickname must not be blank." -> "닉네임을 입력해주세요.";
            case "Bio must be 500 characters or less." -> "자기소개는 500자 이내로 입력해주세요.";
            case "Admin users cannot withdraw through this flow." -> "관리자 계정은 이 방법으로 탈퇴할 수 없습니다.";
            case "Admin users cannot be banned." -> "관리자 계정은 정지할 수 없습니다.";
            default -> message;
        };
    }

    // @Size 기본 메시지는 JVM 로케일에 따라 영어/한국어가 갈린다 — 두 원문 모두 우리 문구로 통일
    private static final Pattern SIZE_MESSAGE_EN =
            Pattern.compile("size must be between (\\d+) and (\\d+)");
    private static final Pattern SIZE_MESSAGE_KO =
            Pattern.compile("크기가 (\\d+)에서 (\\d+) 사이여야 합니다");

    private String translateValidationMessage(String message) {
        if (message == null) return "입력값이 올바르지 않습니다.";
        Matcher sizeEn = SIZE_MESSAGE_EN.matcher(message);
        if (sizeEn.matches()) return sizeLimitMessage(sizeEn.group(1), sizeEn.group(2));
        Matcher sizeKo = SIZE_MESSAGE_KO.matcher(message);
        if (sizeKo.matches()) return sizeLimitMessage(sizeKo.group(1), sizeKo.group(2));
        return switch (message) {
            case "must not be blank" -> "입력해주세요.";
            case "must not be null" -> "필수값입니다.";
            case "must not be empty" -> "하나 이상 입력해야 합니다.";
            default -> message;
        };
    }

    private String sizeLimitMessage(String min, String max) {
        if ("0".equals(min)) return max + "자 이하로 입력해주세요.";
        return min + "~" + max + "자로 입력해주세요.";
    }

    private String friendlyValidationMessage(String field, String message) {
        String label = fieldLabel(field);
        String translated = translateValidationMessage(message);
        if ("필수값입니다.".equals(translated)) return label + "을(를) 선택해주세요.";
        if ("입력해주세요.".equals(translated)) return label + "을(를) 입력해주세요.";
        return label + ": " + translated;
    }

    private String fieldLabel(String field) {
        if (field == null || field.isBlank()) return "입력값";
        return switch (field) {
            case "name" -> "이름";
            case "title" -> "제목";
            case "content" -> "내용";
            case "subject" -> "제목";
            case "message" -> "내용";
            case "reply" -> "답변";
            case "repeatType" -> "반복 방식";
            case "startDate" -> "시작일";
            case "endDate" -> "종료일";
            case "createTime" -> "실행 시간";
            case "routineStartTime" -> "시작 시간";
            case "routineEndTime" -> "종료 시간";
            case "daysOfWeek" -> "요일";
            case "daysOfMonth" -> "날짜";
            case "monthlyWeekOrdinal" -> "주차";
            case "monthlyWeekDay" -> "요일";
            case "email" -> "이메일";
            case "reason" -> "사유";
            default -> "입력값";
        };
    }
}

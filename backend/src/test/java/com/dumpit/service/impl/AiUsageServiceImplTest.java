package com.dumpit.service.impl;

import com.dumpit.entity.User;
import com.dumpit.repository.UserRepository;
import com.dumpit.service.AiUsageLogService;
import com.dumpit.service.AiUsageService.UsageType;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.data.redis.RedisConnectionFailureException;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.ValueOperations;
import org.springframework.test.util.ReflectionTestUtils;

import java.time.Duration;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

class AiUsageServiceImplTest {

    private static final String EMAIL = "user@test.com";
    private static final ZoneId SEOUL = ZoneId.of("Asia/Seoul");

    @SuppressWarnings("unchecked")
    private final ValueOperations<String, String> values = mock(ValueOperations.class);
    private final StringRedisTemplate redisTemplate = mock(StringRedisTemplate.class);
    private final UserRepository userRepository = mock(UserRepository.class);
    private final AiUsageLogService aiUsageLogService = mock(AiUsageLogService.class);
    private final AiUsageServiceImpl aiUsageService =
            new AiUsageServiceImpl(redisTemplate, userRepository, aiUsageLogService);

    private User user;
    private String todayKey;

    @BeforeEach
    void setUp() {
        user = User.of(EMAIL, "tester", "google", "pid");
        UUID userId = UUID.randomUUID();
        ReflectionTestUtils.setField(user, "userId", userId);
        when(userRepository.findByEmail(EMAIL)).thenReturn(Optional.of(user));
        when(redisTemplate.opsForValue()).thenReturn(values);
        todayKey = "ai:usage:user:" + userId + ":" + LocalDate.now(SEOUL).format(DateTimeFormatter.BASIC_ISO_DATE);
    }

    private static LocalDate today() {
        return LocalDate.now(SEOUL);
    }

    @Test
    void consume은_Redis_키에_쓴_KST_날짜를_돌려준다() {
        when(values.increment(todayKey, 5)).thenReturn(5L);

        LocalDate chargedOn = aiUsageService.consume(EMAIL, UsageType.BRAIN_DUMP);

        assertThat(chargedOn).isEqualTo(today());
        verify(values).increment(todayKey, 5);
    }

    @Test
    void consume은_Redis_장애로_통과시켜도_그날_날짜를_돌려준다() {
        when(values.increment(todayKey, 5)).thenThrow(new RedisConnectionFailureException("down"));

        assertThat(aiUsageService.consume(EMAIL, UsageType.BRAIN_DUMP)).isEqualTo(today());
        verify(aiUsageLogService).record(user, UsageType.BRAIN_DUMP, 0, true, "REDIS_UNAVAILABLE");
    }

    @Test
    void 오늘_차감분은_Redis에서_5를_빼고_보정행을_남긴다() {
        when(redisTemplate.hasKey(todayKey)).thenReturn(true);
        when(values.decrement(todayKey, 5)).thenReturn(37L);

        aiUsageService.refund(EMAIL, UsageType.BRAIN_DUMP, today(), "REFUND_EXTRACT_FAILED");

        verify(values).decrement(todayKey, 5);
        verify(values, never()).set(anyString(), anyString(), any(Duration.class));
        verify(aiUsageLogService).record(user, "BRAIN_DUMP", -5, 37, true, "REFUND_EXTRACT_FAILED");
    }

    @Test
    void 음수가_되면_0으로() {
        when(redisTemplate.hasKey(todayKey)).thenReturn(true);
        when(values.decrement(todayKey, 5)).thenReturn(-3L);

        aiUsageService.refund(EMAIL, UsageType.BRAIN_DUMP, today(), "REFUND_EXTRACT_FAILED");

        verify(values).set(eq(todayKey), eq("0"), any(Duration.class));
        verify(aiUsageLogService).record(user, "BRAIN_DUMP", -5, 0, true, "REFUND_EXTRACT_FAILED");
    }

    @Test
    void 키가_없으면_Redis를_줄이지_않고_보정행만() {
        when(redisTemplate.hasKey(todayKey)).thenReturn(false);

        aiUsageService.refund(EMAIL, UsageType.BRAIN_DUMP, today(), "REFUND_CLASSIFY_FAILED");

        verify(values, never()).decrement(anyString(), anyLong());
        verify(values, never()).set(anyString(), anyString(), any(Duration.class));
        verify(aiUsageLogService).record(user, "BRAIN_DUMP", -5, 0, true, "REFUND_CLASSIFY_FAILED");
    }

    @Test
    void 어제_차감분은_Redis를_건드리지_않고_보정행만() {
        aiUsageService.refund(EMAIL, UsageType.BRAIN_DUMP, today().minusDays(1), "REFUND_EXTRACT_FAILED");

        verifyNoInteractions(redisTemplate);
        verify(aiUsageLogService).record(user, "BRAIN_DUMP", -5, 0, true, "REFUND_EXTRACT_FAILED");
    }

    @Test
    void Redis_장애에도_예외_없이_보정행() {
        when(redisTemplate.hasKey(todayKey)).thenThrow(new RedisConnectionFailureException("down"));

        assertThatCode(() -> aiUsageService.refund(
                EMAIL, UsageType.BRAIN_DUMP, today(), "REFUND_DUPLICATE_REQUEST")).doesNotThrowAnyException();

        verify(aiUsageLogService).record(user, "BRAIN_DUMP", -5, 0, true, "REFUND_DUPLICATE_REQUEST");
    }
}

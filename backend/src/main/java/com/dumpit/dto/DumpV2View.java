package com.dumpit.dto;

import com.dumpit.service.dump.DumpItem;
import com.fasterxml.jackson.annotation.JsonInclude;

import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;

public record DumpV2View(
        UUID dumpId,
        String stage,
        String text,
        List<DumpSegmentJson> segments,
        int extractAttempts,
        LocalDateTime createdAt,
        // 뽑기가 끝난 덤프(EXTRACTED·CONFIRMED)에만 있다
        @JsonInclude(JsonInclude.Include.NON_NULL) List<DumpItem> items,
        @JsonInclude(JsonInclude.Include.NON_NULL) Boolean truncated,
        // 시도를 다 쓰고 실패한 덤프에만 true — 어느 경로로 닫혔든 점수는 이미 돌려줬다
        @JsonInclude(JsonInclude.Include.NON_NULL) Boolean refunded
) {}

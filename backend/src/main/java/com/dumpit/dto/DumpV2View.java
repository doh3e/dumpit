package com.dumpit.dto;

import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;

public record DumpV2View(
        UUID dumpId,
        String stage,
        String text,
        List<DumpSegmentJson> segments,
        int extractAttempts,
        LocalDateTime createdAt
) {}

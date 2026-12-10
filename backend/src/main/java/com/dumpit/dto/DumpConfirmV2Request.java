package com.dumpit.dto;

import com.dumpit.service.dump.DumpItemKind;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.LocalDateTime;
import java.util.List;

/**
 * 항목 칸에는 Bean Validation 제약을 걸지 않는다. 걸면 VALIDATION_ERROR가 먼저 나가 클라이언트가 틀린 항목을 짚지 못한다.
 * 칸 한도는 UnifiedDumpServiceImpl.confirm이 항목마다 검사해 DUMP_ITEM_INVALID{itemKey, field}로 돌려준다.
 */
public record DumpConfirmV2Request(@NotEmpty @Size(max = 200) List<@NotNull Item> items) {

    public record Item(String key, DumpItemKind kind, TaskInput task, IdeaInput idea) {}

    public record TaskInput(String title, String description, LocalDateTime deadline, Integer estimatedMinutes,
                            Double priorityScore, String category) {}

    public record IdeaInput(String title, String content, String category, String parentKey) {}
}

package com.dumpit.service.dump;

import java.util.List;

public record DumpItem(String key, DumpItemKind kind, List<Integer> sourceSegments, TaskPart task, IdeaPart idea) {

    public record TaskPart(String title, String description, String deadline, Integer estimatedMinutes,
                           Double priorityScore, String category) {}

    public record IdeaPart(String title, String content, String category, String parentKey) {}
}

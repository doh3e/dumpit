package com.dumpit.service.dump;

import java.util.ArrayList;
import java.util.List;

/** 짝짓기가 끝난 항목에서 할 일(TASK·BOTH)을 첫 근거 순서로 max개까지만 남긴다. 넘친 만큼은 조용히 버리지 않고 truncated로 알린다. */
public final class DumpTaskCap {

    public static final int MAX_TASKS = 20;

    private DumpTaskCap() {}

    public record Capped(List<DumpItem> items, boolean truncated) {}

    public static Capped cap(List<DumpItem> items, int max) {
        List<DumpItem> out = new ArrayList<>(items.size());
        int tasks = 0;
        boolean truncated = false;
        for (DumpItem item : items) {
            if (item.kind() == DumpItemKind.IDEA) {
                out.add(item);
            } else if (tasks < max) {
                tasks++;
                out.add(item);
            } else if (item.kind() == DumpItemKind.BOTH) {
                truncated = true;
                out.add(new DumpItem(item.key(), DumpItemKind.IDEA, item.sourceSegments(), null, item.idea()));
            } else {
                truncated = true;
            }
        }
        return new Capped(out, truncated);
    }
}

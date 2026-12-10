package com.dumpit.service.dump;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

public final class DumpLabels {

    private DumpLabels() {
    }

    /** 1단계 응답 (번호, 라벨) 목록을 문장 수만큼의 라벨로 채운다. 빠진 번호·모르는 라벨은 IDEA, 같은 번호는 처음 것만 쓴다. */
    public static List<SegmentLabel> complete(int count, List<Map.Entry<Integer, String>> raw) {
        SegmentLabel[] labels = new SegmentLabel[count];
        for (Map.Entry<Integer, String> entry : raw) {
            Integer n = entry.getKey();
            if (n == null || n < 1 || n > count || labels[n - 1] != null) {
                continue;
            }
            labels[n - 1] = parse(entry.getValue());
        }
        List<SegmentLabel> out = new ArrayList<>(count);
        for (SegmentLabel label : labels) {
            out.add(label == null ? SegmentLabel.IDEA : label);
        }
        return out;
    }

    private static SegmentLabel parse(String raw) {
        if (raw == null) {
            return SegmentLabel.IDEA;
        }
        try {
            return SegmentLabel.valueOf(raw);
        } catch (IllegalArgumentException e) {
            return SegmentLabel.IDEA;
        }
    }
}

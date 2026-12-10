package com.dumpit.service.dump;

import org.junit.jupiter.api.Test;

import java.util.AbstractMap.SimpleEntry;
import java.util.List;
import java.util.Map;

import static com.dumpit.service.dump.SegmentLabel.BOTH;
import static com.dumpit.service.dump.SegmentLabel.IDEA;
import static com.dumpit.service.dump.SegmentLabel.NOISE;
import static com.dumpit.service.dump.SegmentLabel.TASK;
import static org.assertj.core.api.Assertions.assertThat;

class DumpLabelsTest {

    private static Map.Entry<Integer, String> e(Integer n, String label) {
        return new SimpleEntry<>(n, label);
    }

    @Test
    void 빠진_번호는_IDEA() {
        assertThat(DumpLabels.complete(3, List.of(e(1, "TASK"), e(3, "NOISE"))))
                .containsExactly(TASK, IDEA, NOISE);
    }

    @Test
    void 범위_밖_번호와_중복은_무시() {
        assertThat(DumpLabels.complete(3, List.of(e(0, "TASK"), e(4, "BOTH"), e(2, "BOTH"), e(2, "TASK"))))
                .containsExactly(IDEA, BOTH, IDEA);
    }

    @Test
    void 모르는_라벨은_IDEA() {
        assertThat(DumpLabels.complete(4, List.of(e(1, "CHORE"), e(2, null), e(3, "task"), e(4, "BOTH"))))
                .containsExactly(IDEA, IDEA, IDEA, BOTH);
    }

    @Test
    void 번호가_없는_항목은_무시하고_빈_응답은_모두_IDEA() {
        assertThat(DumpLabels.complete(2, List.of(e(null, "TASK")))).containsExactly(IDEA, IDEA);
        assertThat(DumpLabels.complete(2, List.of())).containsExactly(IDEA, IDEA);
    }
}

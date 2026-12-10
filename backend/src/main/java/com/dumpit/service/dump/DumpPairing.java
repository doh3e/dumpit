package com.dumpit.service.dump;

import com.dumpit.service.OpenAiService.DumpIdeaNodeV2;
import com.dumpit.service.OpenAiService.DumpTaskV2;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.IdentityHashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeSet;

/** 설계 §3.4: 둘 다 문장의 할 일·아이디어를 1:1로 짝짓고 첫 근거 순서로 항목을 정렬한다. */
public final class DumpPairing {

    private DumpPairing() {}

    private record Entry(DumpItemKind kind, List<Integer> sources, DumpTaskV2 task, DumpIdeaNodeV2 idea) {}

    public static List<DumpItem> pair(List<SegmentLabel> labels, List<DumpTaskV2> tasks, List<DumpIdeaNodeV2> ideaRoots) {
        List<SegmentLabel> labelList = labels == null ? List.of() : labels;
        List<DumpTaskV2> taskList = tasks == null ? List.of() : tasks;
        List<DumpIdeaNodeV2> ideas = new ArrayList<>();
        Map<DumpIdeaNodeV2, DumpIdeaNodeV2> parentOf = new IdentityHashMap<>();
        if (ideaRoots != null) {
            for (DumpIdeaNodeV2 root : ideaRoots) flatten(root, null, ideas, parentOf);
        }

        Map<DumpTaskV2, Boolean> pairedTasks = new IdentityHashMap<>();
        Map<DumpIdeaNodeV2, Boolean> pairedIdeas = new IdentityHashMap<>();
        List<Entry> entries = new ArrayList<>();

        for (int s = 1; s <= labelList.size(); s++) {
            if (labelList.get(s - 1) != SegmentLabel.BOTH) continue;
            final int seg = s;
            DumpTaskV2 t = taskList.stream()
                    .filter(x -> !pairedTasks.containsKey(x) && cites(x.sourceSegments(), seg))
                    .findFirst().orElse(null);
            DumpIdeaNodeV2 i = ideas.stream()
                    .filter(x -> !pairedIdeas.containsKey(x) && isLeaf(x) && cites(x.sourceSegments(), seg))
                    .findFirst().orElse(null);
            if (t == null || i == null) continue;
            pairedTasks.put(t, true);
            pairedIdeas.put(i, true);
            TreeSet<Integer> union = new TreeSet<>();
            addAll(union, t.sourceSegments());
            addAll(union, i.sourceSegments());
            entries.add(new Entry(DumpItemKind.BOTH, List.copyOf(union), t, i));
        }
        for (DumpTaskV2 t : taskList) {
            if (!pairedTasks.containsKey(t)) entries.add(new Entry(DumpItemKind.TASK, sorted(t.sourceSegments()), t, null));
        }
        for (DumpIdeaNodeV2 i : ideas) {
            if (!pairedIdeas.containsKey(i)) entries.add(new Entry(DumpItemKind.IDEA, sorted(i.sourceSegments()), null, i));
        }

        entries.sort(Comparator.comparingInt(e -> e.sources().isEmpty() ? Integer.MAX_VALUE : e.sources().get(0)));

        Map<DumpIdeaNodeV2, String> keyOfIdea = new IdentityHashMap<>();
        for (int k = 0; k < entries.size(); k++) {
            Entry e = entries.get(k);
            if (e.idea() != null) keyOfIdea.put(e.idea(), "i" + (k + 1));
        }

        List<DumpItem> items = new ArrayList<>(entries.size());
        for (int k = 0; k < entries.size(); k++) {
            Entry e = entries.get(k);
            DumpItem.TaskPart task = e.task() == null ? null : new DumpItem.TaskPart(
                    e.task().title(), e.task().description(), e.task().deadline(),
                    e.task().estimatedMinutes(), e.task().priorityScore(), e.task().category());
            DumpItem.IdeaPart idea = null;
            if (e.idea() != null) {
                DumpIdeaNodeV2 parent = parentOf.get(e.idea());
                String parentKey = parent == null ? null : keyOfIdea.get(parent);
                idea = new DumpItem.IdeaPart(e.idea().title(), e.idea().content(), e.idea().category(), parentKey);
            }
            items.add(new DumpItem("i" + (k + 1), e.kind(), e.sources(), task, idea));
        }
        return items;
    }

    private static void flatten(DumpIdeaNodeV2 node, DumpIdeaNodeV2 parent, List<DumpIdeaNodeV2> out,
                                Map<DumpIdeaNodeV2, DumpIdeaNodeV2> parentOf) {
        if (node == null) return;
        out.add(node);
        if (parent != null) parentOf.put(node, parent);
        if (node.children() != null) {
            for (DumpIdeaNodeV2 c : node.children()) flatten(c, node, out, parentOf);
        }
    }

    private static boolean isLeaf(DumpIdeaNodeV2 n) {
        return n.children() == null || n.children().isEmpty();
    }

    private static boolean cites(List<Integer> sources, int seg) {
        return sources != null && sources.contains(seg);
    }

    private static void addAll(TreeSet<Integer> set, List<Integer> src) {
        if (src != null) set.addAll(src);
    }

    private static List<Integer> sorted(List<Integer> src) {
        return src == null ? List.of() : src.stream().distinct().sorted().toList();
    }
}

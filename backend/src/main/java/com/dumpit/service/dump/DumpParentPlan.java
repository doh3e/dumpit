package com.dumpit.service.dump;

import com.dumpit.dto.DumpConfirmV2Request.Item;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * 확정 본문의 아이디어 부모와 저장 순서(설계 §6·§7).
 * 웹 dumpItems.js·앱 items.ts의 실효 부모·buildTree와 같은 규칙이어야 한다 — 세 곳 모두
 * test 자원 dump-v2/dump-item-cases.json의 같은 경우로 시험한다.
 * <ul>
 *   <li>부모는 본문에 있고, 종류에 아이디어가 있고(IDEA·BOTH), 자기 자신이 아니고, 순환에 들지 않을 때만 잇는다.
 *       아니면 뿌리다. 순환에 든 항목은 모두 뿌리다.</li>
 *   <li>깊이 3(뿌리 = 1)을 넘는 항목은 깊이 2 조상 밑으로 옮긴다.</li>
 *   <li>저장 순서는 뿌리를 요청 순서로 두고, 각 항목 바로 뒤에 그 자식을 요청 순서로 둔다(깊이 우선).</li>
 * </ul>
 */
public final class DumpParentPlan {

    static final int MAX_DEPTH = 3;

    private DumpParentPlan() {}

    /** parentOf에는 부모가 있는 항목만 있다. */
    public record Plan(List<String> ideaSaveOrder, Map<String, String> parentOf) {}

    public static Plan resolve(List<Item> items) {
        Map<String, Item> ideas = new LinkedHashMap<>();
        for (Item item : items) {
            if (hasIdea(item)) ideas.putIfAbsent(item.key(), item);
        }

        Map<String, String> requested = new HashMap<>();
        for (Item item : ideas.values()) {
            String parentKey = item.idea().parentKey();
            if (parentKey != null && !parentKey.equals(item.key()) && ideas.containsKey(parentKey)) {
                requested.put(item.key(), parentKey);
            }
        }
        Map<String, String> linked = new HashMap<>();
        for (Map.Entry<String, String> link : requested.entrySet()) {
            if (!onCycle(link.getKey(), requested)) linked.put(link.getKey(), link.getValue());
        }

        Map<String, String> parentOf = new HashMap<>();
        for (String key : ideas.keySet()) {
            List<String> ancestors = ancestors(key, linked);
            if (ancestors.isEmpty()) continue;
            boolean tooDeep = ancestors.size() + 1 > MAX_DEPTH;
            parentOf.put(key, tooDeep ? ancestors.get(ancestors.size() - (MAX_DEPTH - 1)) : ancestors.get(0));
        }

        Map<String, List<String>> children = new HashMap<>();
        for (String key : ideas.keySet()) {
            String parent = parentOf.get(key);
            if (parent != null) children.computeIfAbsent(parent, k -> new ArrayList<>()).add(key);
        }
        List<String> order = new ArrayList<>(ideas.size());
        for (String key : ideas.keySet()) {
            if (!parentOf.containsKey(key)) appendSubtree(key, children, order);
        }
        return new Plan(List.copyOf(order), Map.copyOf(parentOf));
    }

    public static boolean hasIdea(Item item) {
        return item.kind() != null && item.kind() != DumpItemKind.TASK && item.idea() != null;
    }

    private static boolean onCycle(String key, Map<String, String> requested) {
        Set<String> seen = new HashSet<>();
        for (String cursor = requested.get(key); cursor != null && seen.add(cursor); cursor = requested.get(cursor)) {
            if (cursor.equals(key)) return true;
        }
        return false;
    }

    /** 가까운 조상부터 뿌리까지. linked에는 순환이 없다. */
    private static List<String> ancestors(String key, Map<String, String> linked) {
        List<String> out = new ArrayList<>();
        for (String cursor = linked.get(key); cursor != null; cursor = linked.get(cursor)) {
            out.add(cursor);
        }
        return out;
    }

    private static void appendSubtree(String key, Map<String, List<String>> children, List<String> order) {
        order.add(key);
        for (String child : children.getOrDefault(key, List.of())) {
            appendSubtree(child, children, order);
        }
    }
}

package com.dumpit.service;

import java.time.LocalDate;
import java.time.OffsetDateTime;

import com.dumpit.entity.User;

public interface AiUsageService {

    int DAILY_LIMIT = 100;

    enum UsageType {
        TASK_PRIORITY(1),
        TASK_REANALYZE(1),
        SUBTASK_PROPOSAL(3),
        BRAIN_DUMP(5),
        IDEA_EXTRACT(5);

        private final int cost;

        UsageType(int cost) {
            this.cost = cost;
        }

        public int cost() {
            return cost;
        }
    }

    AiUsageStatus getStatus(String email);

    AiUsageStatus getStatusForUser(User user);

    /** 차감한 날(KST, Redis 키의 날짜)을 돌려준다. 되돌릴 때 refund의 chargedOn으로 그대로 넘긴다. */
    LocalDate consume(String email, UsageType usageType);

    AiUsageStatus consumeVariable(String email, UsageType usageType, int cost);

    /**
     * 차감 한 번을 되돌린다. -cost 보정 행은 늘 남긴다. Redis는 chargedOn이 오늘(KST)이고 키가 있을 때만 줄인다 —
     * 지난 날의 키는 이미 만료됐고, 오늘 키를 줄이면 오늘 쓴 몫을 깎아 주게 된다.
     * note: REFUND_CLASSIFY_FAILED, REFUND_EXTRACT_FAILED, REFUND_DUPLICATE_REQUEST
     */
    void refund(String email, UsageType usageType, LocalDate chargedOn, String note);

    record AiUsageStatus(
            int used,
            int limit,
            int remaining,
            OffsetDateTime resetAt
    ) {}
}

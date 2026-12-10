package com.dumpit.service;

import com.dumpit.dto.DumpItemsResponse;
import com.dumpit.dto.DumpV2View;

import java.util.UUID;

public interface UnifiedDumpService {

    Created create(String email, String rawText, UUID requestId);

    /** 2단계. 이미 EXTRACTED·CONFIRMED면 저장된 결과를 돌려주고 모델을 부르지 않는다. 과금 없음. */
    DumpItemsResponse extract(String email, UUID dumpId);

    record Created(DumpV2View view, boolean reused) {}
}

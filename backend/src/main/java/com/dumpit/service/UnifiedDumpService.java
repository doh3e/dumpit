package com.dumpit.service;

import com.dumpit.dto.DumpConfirmV2Request;
import com.dumpit.dto.DumpConfirmV2Response;
import com.dumpit.dto.DumpItemsResponse;
import com.dumpit.dto.DumpV2View;

import java.util.UUID;

public interface UnifiedDumpService {

    Created create(String email, String rawText, UUID requestId);

    /** 임시 저장 복원용 조회. 과금 없음. 멈춘 시도 2는 여기서도 실패로 닫고 환불한다. */
    DumpV2View get(String email, UUID dumpId);

    /** 2단계. 이미 EXTRACTED·CONFIRMED면 저장된 결과를 돌려주고 모델을 부르지 않는다. 과금 없음. */
    DumpItemsResponse extract(String email, UUID dumpId);

    /** EXTRACTED 덤프를 한 번만 확정해 할 일·아이디어를 한 트랜잭션으로 만든다. 과금 없음. */
    DumpConfirmV2Response confirm(String email, UUID dumpId, DumpConfirmV2Request req);

    record Created(DumpV2View view, boolean reused) {}
}

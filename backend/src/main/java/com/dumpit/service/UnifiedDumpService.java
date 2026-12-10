package com.dumpit.service;

import com.dumpit.dto.DumpV2View;

import java.util.UUID;

public interface UnifiedDumpService {

    Created create(String email, String rawText, UUID requestId);

    record Created(DumpV2View view, boolean reused) {}
}

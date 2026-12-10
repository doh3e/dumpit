package com.dumpit.controller;

import com.dumpit.dto.DumpConfirmV2Request;
import com.dumpit.dto.DumpConfirmV2Response;
import com.dumpit.dto.DumpItemsResponse;
import com.dumpit.dto.DumpV2Request;
import com.dumpit.dto.DumpV2View;
import com.dumpit.service.UnifiedDumpService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.core.user.OAuth2User;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

@RestController
@RequestMapping("/brain-dump")
@RequiredArgsConstructor
public class BrainDumpV2Controller {

    private final UnifiedDumpService unifiedDumpService;

    @PostMapping("/v2")
    public ResponseEntity<DumpV2View> create(
            @AuthenticationPrincipal OAuth2User principal,
            @Valid @RequestBody DumpV2Request req) {

        UnifiedDumpService.Created created =
                unifiedDumpService.create(principal.getAttribute("email"), req.rawText(), req.requestId());
        return ResponseEntity.status(created.reused() ? HttpStatus.OK : HttpStatus.CREATED).body(created.view());
    }

    @GetMapping("/{dumpId}")
    public ResponseEntity<DumpV2View> get(
            @AuthenticationPrincipal OAuth2User principal,
            @PathVariable UUID dumpId) {

        return ResponseEntity.ok(unifiedDumpService.get(principal.getAttribute("email"), dumpId));
    }

    @PostMapping("/{dumpId}/extract")
    public ResponseEntity<DumpItemsResponse> extract(
            @AuthenticationPrincipal OAuth2User principal,
            @PathVariable UUID dumpId) {

        return ResponseEntity.ok(unifiedDumpService.extract(principal.getAttribute("email"), dumpId));
    }

    @PostMapping("/{dumpId}/confirm-v2")
    public ResponseEntity<DumpConfirmV2Response> confirm(
            @AuthenticationPrincipal OAuth2User principal,
            @PathVariable UUID dumpId,
            @Valid @RequestBody DumpConfirmV2Request req) {

        return ResponseEntity.status(HttpStatus.CREATED)
                .body(unifiedDumpService.confirm(principal.getAttribute("email"), dumpId, req));
    }
}

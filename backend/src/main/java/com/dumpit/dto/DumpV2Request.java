package com.dumpit.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;

import java.util.UUID;

public record DumpV2Request(
        @NotBlank String rawText,
        @NotNull UUID requestId
) {}

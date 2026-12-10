package com.dumpit.dto;

import java.util.List;

public record DumpConfirmV2Response(List<TaskResponse> tasks, List<IdeaResponse> ideas) {}

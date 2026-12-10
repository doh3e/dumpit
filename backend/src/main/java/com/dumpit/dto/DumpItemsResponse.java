package com.dumpit.dto;

import com.dumpit.service.dump.DumpItem;

import java.util.List;
import java.util.UUID;

public record DumpItemsResponse(UUID dumpId, String stage, List<DumpItem> items, boolean truncated) {}

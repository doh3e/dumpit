package com.dumpit.dto;

/** brain_dumps.segments 한 줄이자 응답 문장. start·end는 저장 원문 위 UTF-16 [start, end)다. */
public record DumpSegmentJson(int n, int start, int end, String label, boolean heading) {}

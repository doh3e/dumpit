package com.dumpit.service.dump;

/** 저장 원문 위의 한 문장. start·end는 UTF-16 인덱스([start, end))이며 JS 클라이언트의 인덱스와 같다. */
public record DumpSegment(int n, int start, int end, boolean heading) {

    public String textOf(String text) {
        return text.substring(start, end);
    }
}

package com.dumpit.service.impl;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class UnifiedDumpServiceImplTest {

    @Test
    void trimLikeJs는_isWhitespace에_더해_줄바꿈없는_공백과_BOM을_앞뒤에서_지운다() {
        for (char c : new char[]{0x00A0, 0x2007, 0x202F, 0xFEFF}) {
            assertThat(UnifiedDumpServiceImpl.trimLikeJs(c + "가 나" + c))
                    .as("U+%04X", (int) c).isEqualTo("가 나");
        }
        assertThat(UnifiedDumpServiceImpl.trimLikeJs(" \t\r\n\u3000가\u2028\u2029")).isEqualTo("가");
    }

    @Test
    void trimLikeJs는_가운데_공백과_폭없는_공백은_남긴다() {
        assertThat(UnifiedDumpServiceImpl.trimLikeJs("\u200B가\u00A0나\u200B")).isEqualTo("\u200B가\u00A0나\u200B");
        assertThat(UnifiedDumpServiceImpl.trimLikeJs("\u00A0\uFEFF ")).isEmpty();
        assertThat(UnifiedDumpServiceImpl.trimLikeJs("")).isEmpty();
    }
}

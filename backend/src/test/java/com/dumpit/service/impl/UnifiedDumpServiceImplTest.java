package com.dumpit.service.impl;

import org.hibernate.exception.ConstraintViolationException;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataIntegrityViolationException;

import java.sql.SQLException;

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

    private static DataIntegrityViolationException viaHibernate(String sqlState, String message) {
        SQLException root = new SQLException(message, sqlState);
        return new DataIntegrityViolationException("could not execute statement",
                new ConstraintViolationException("could not execute statement", root, "insert into brain_dumps", null));
    }

    @Test
    void 중복_요청은_requestId_고유_제약_위반으로_가리고_메시지_언어와_무관하다() {
        assertThat(UnifiedDumpServiceImpl.isDuplicateRequest(viaHibernate("23505",
                "ERROR: duplicate key value violates unique constraint \"uk_brain_dumps_user_request\"\n"
                        + "  Detail: Key (user_id, client_request_id)=(a, b) already exists."))).isTrue();
        assertThat(UnifiedDumpServiceImpl.isDuplicateRequest(viaHibernate("23505",
                "오류: 중복된 키 값이 \"uk_brain_dumps_user_request\" 고유 제약 조건을 위반함"))).isTrue();
    }

    @Test
    void 다른_무결성_오류는_중복_요청이_아니다() {
        assertThat(UnifiedDumpServiceImpl.isDuplicateRequest(viaHibernate("23505",
                "ERROR: duplicate key value violates unique constraint \"brain_dumps_pkey\""))).isFalse();
        assertThat(UnifiedDumpServiceImpl.isDuplicateRequest(viaHibernate("23503",
                "ERROR: insert or update on table \"brain_dumps\" violates foreign key constraint \"fk_user\""))).isFalse();
        assertThat(UnifiedDumpServiceImpl.isDuplicateRequest(
                new DataIntegrityViolationException("uk_brain_dumps_user_request"))).isFalse();
    }
}

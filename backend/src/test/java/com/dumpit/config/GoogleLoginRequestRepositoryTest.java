package com.dumpit.config;

import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import static org.assertj.core.api.Assertions.assertThat;

class GoogleLoginRequestRepositoryTest {
    @ParameterizedTest
    @CsvSource({
            "https://dumpit.kr, true",
            "https://www.dumpit.kr/, true",
            "http://www.dumpit.kr, false",
            "https://www.dumpit.kr.example, false",
            "https://dev.dumpit-4we.pages.dev, false",
            "http://localhost:5173, false"
    })
    void 운영_복귀_주소에서만_dev_미리보기를_허용한다(String frontendUrl, boolean expected) {
        assertThat(new GoogleLoginRequestRepository(frontendUrl).supportsDevPreview()).isEqualTo(expected);
    }
}

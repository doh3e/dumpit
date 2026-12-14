package com.dumpit.api;

import com.dumpit.service.CustomOAuth2UserService;
import com.dumpit.service.impl.CustomOAuth2UserServiceImpl;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.security.oauth2.client.endpoint.OAuth2AccessTokenResponseClient;
import org.springframework.security.oauth2.client.endpoint.OAuth2AuthorizationCodeGrantRequest;
import org.springframework.security.oauth2.core.OAuth2AccessToken;
import org.springframework.security.oauth2.core.OAuth2AuthenticationException;
import org.springframework.security.oauth2.core.endpoint.OAuth2AccessTokenResponse;
import org.springframework.security.oauth2.core.user.DefaultOAuth2User;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.web.util.UriComponentsBuilder;

import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.options;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@TestPropertySource(properties = {
        "app.frontend-url=https://www.dumpit.kr",
        "app.cors.allowed-origins=https://dumpit.kr,https://www.dumpit.kr",
        "spring.security.oauth2.client.provider.google.token-uri=http://127.0.0.1:1/token"
})
class GoogleLoginRedirectTest extends ApiIntegrationTestBase {
    private static final String DEV = "https://dev.dumpit-4we.pages.dev";
    private static final String PROD = "https://www.dumpit.kr";
    private static final String CALLBACK = "/login/oauth2/code/google";

    @MockitoBean OAuth2AccessTokenResponseClient<OAuth2AuthorizationCodeGrantRequest> tokens;
    @MockitoBean CustomOAuth2UserService googleUsers;

    private String start(MockHttpSession session, String query) throws Exception {
        var response = mockMvc.perform(get("/oauth2/authorization/google" + query).session(session))
                .andExpect(status().is3xxRedirection()).andReturn().getResponse();
        var params = UriComponentsBuilder.fromUriString(response.getRedirectedUrl()).build().getQueryParams();
        assertThat(params).doesNotContainKeys("web", "restore", "calendar_consent");
        if (query.contains("calendar_consent=1")) assertThat(params.getFirst("prompt")).isEqualTo("consent");
        assertThat(params.getFirst("state")).isNotBlank();
        return URLDecoder.decode(params.getFirst("state"), StandardCharsets.UTF_8);
    }

    private void mockGoogle() {
        when(tokens.getTokenResponse(any())).thenReturn(OAuth2AccessTokenResponse.withToken("mock-token")
                .tokenType(OAuth2AccessToken.TokenType.BEARER).expiresIn(3600).build());
        when(googleUsers.loadUser(any())).thenReturn(new DefaultOAuth2User(Set.of(),
                Map.of("sub", "test-a", "email", USER_A), "sub"));
    }

    @Test
    void dev로그인과_달력_재동의는_dev로_돌아가고_세션이_유지된다() throws Exception {
        mockGoogle();
        for (String query : new String[]{"?web=dev", "?calendar_consent=1&web=dev"}) {
            var session = new MockHttpSession();
            String state = start(session, query);
            mockMvc.perform(get(CALLBACK).session(session).param("code", "ok").param("state", state))
                    .andExpect(redirectedUrl(DEV + "/dashboard"));
            mockMvc.perform(get("/auth/me").session(session).header("Origin", DEV)
                            .header("X-Requested-With", "XMLHttpRequest"))
                    .andExpect(status().isOk())
                    .andExpect(header().string("Access-Control-Allow-Origin", DEV))
                    .andExpect(header().string("Access-Control-Allow-Credentials", "true"))
                    .andExpect(jsonPath("$.email").value(USER_A));
            mockMvc.perform(post("/auth/logout").session(session).header("Origin", DEV)
                            .header("X-Requested-With", "XMLHttpRequest"))
                    .andExpect(status().isNoContent());
            assertThat(session.isInvalid()).isTrue();
        }
    }

    @Test
    void 기본_로그인이나_임의_주소는_콜백에_dev를_붙여도_운영으로_돌아간다() throws Exception {
        mockGoogle();
        for (String query : new String[]{"", "?web=https://elsewhere.example", "?web=dev&web=other"}) {
            var session = new MockHttpSession();
            String state = start(session, query);
            mockMvc.perform(get(CALLBACK).session(session).param("code", "ok").param("state", state)
                            .param("web", "dev"))
                    .andExpect(redirectedUrl(PROD + "/dashboard"));
        }
    }

    @Test
    void 복구_확인과_복구_완료_안내도_dev에_남는다() throws Exception {
        mockGoogle();
        var session = new MockHttpSession();
        String state = start(session, "?web=dev");
        when(googleUsers.loadUser(any())).thenThrow(new OAuth2AuthenticationException("withdrawal_pending"))
                .thenReturn(new DefaultOAuth2User(Set.of(), Map.of("sub", "test-a", "email", USER_A), "sub"));
        mockMvc.perform(get(CALLBACK).session(session).param("code", "pending").param("state", state))
                .andExpect(redirectedUrl(DEV + "/?error=withdrawal_pending"));

        state = start(session, "?restore=1&web=dev");
        assertThat(session.getAttribute(CustomOAuth2UserServiceImpl.RESTORE_INTENT_SESSION_ATTRIBUTE)).isEqualTo(true);
        mockMvc.perform(get(CALLBACK).session(session).param("code", "restored").param("state", state)
                        .requestAttr(CustomOAuth2UserServiceImpl.ACCOUNT_RESTORED_ATTRIBUTE, true))
                .andExpect(redirectedUrl(DEV + "/dashboard?restored=1"));
    }

    @Test
    void 취소와_다른_탭의_재시도에서_잘못된_state로_dev를_선택하지_않는다() throws Exception {
        var session = new MockHttpSession();
        String state = start(session, "?web=dev");
        mockMvc.perform(get(CALLBACK).session(session).param("error", "access_denied"))
                .andExpect(redirectedUrl(PROD + "/?error=login_failed"));
        mockMvc.perform(get(CALLBACK).session(session).param("error", "access_denied").param("state", "unmatched"))
                .andExpect(redirectedUrl(PROD + "/?error=login_failed"));
        mockMvc.perform(get(CALLBACK).session(session).param("error", "access_denied").param("state", state))
                .andExpect(redirectedUrl(DEV + "/?error=login_failed"));
        mockMvc.perform(get(CALLBACK).session(session).param("error", "access_denied").param("state", state))
                .andExpect(redirectedUrl(PROD + "/?error=login_failed"));
        String oldState = start(session, "?web=dev");
        String newState = start(session, "");
        for (String candidate : new String[]{oldState, newState}) {
            mockMvc.perform(get(CALLBACK).session(session).param("error", "access_denied").param("state", candidate))
                    .andExpect(redirectedUrl(PROD + "/?error=login_failed"));
        }
    }

    @Test
    void 운영과_고정_dev_출처만_인증된_API_요청을_허용한다() throws Exception {
        for (String origin : new String[]{DEV, PROD, "https://dumpit.kr"}) {
            mockMvc.perform(options("/auth/me").header("Origin", origin)
                            .header("Access-Control-Request-Method", "GET")
                            .header("Access-Control-Request-Headers", "X-Requested-With"))
                    .andExpect(status().isOk())
                    .andExpect(header().string("Access-Control-Allow-Origin", origin))
                    .andExpect(header().string("Access-Control-Allow-Credentials", "true"));
        }
        for (String origin : new String[]{"https://abc.dumpit-4we.pages.dev", DEV + ".example", "http://dev.dumpit-4we.pages.dev"}) {
            mockMvc.perform(options("/auth/me").header("Origin", origin)
                            .header("Access-Control-Request-Method", "GET"))
                    .andExpect(status().isForbidden())
                    .andExpect(header().doesNotExist("Access-Control-Allow-Origin"));
        }
    }
}

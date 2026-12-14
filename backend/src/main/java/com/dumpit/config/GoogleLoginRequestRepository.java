package com.dumpit.config;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.oauth2.client.web.AuthorizationRequestRepository;
import org.springframework.security.oauth2.client.web.HttpSessionOAuth2AuthorizationRequestRepository;
import org.springframework.security.oauth2.core.endpoint.OAuth2AuthorizationRequest;
import org.springframework.stereotype.Component;

@Component
final class GoogleLoginRequestRepository implements AuthorizationRequestRepository<OAuth2AuthorizationRequest> {
    static final String DEV_ORIGIN = "https://dev.dumpit-4we.pages.dev";
    private static final String DEV_LOGIN = GoogleLoginRequestRepository.class.getName() + ".dev";

    private final HttpSessionOAuth2AuthorizationRequestRepository sessions =
            new HttpSessionOAuth2AuthorizationRequestRepository();
    private final String frontendUrl;

    GoogleLoginRequestRepository(@Value("${app.frontend-url}") String frontendUrl) {
        this.frontendUrl = frontendUrl.replaceFirst("/+$", "");
    }

    boolean supportsDevPreview() {
        return "https://dumpit.kr".equals(frontendUrl) || "https://www.dumpit.kr".equals(frontendUrl);
    }

    String returnOrigin(HttpServletRequest request) {
        return Boolean.TRUE.equals(request.getAttribute(DEV_LOGIN)) ? DEV_ORIGIN : frontendUrl;
    }

    @Override
    public OAuth2AuthorizationRequest loadAuthorizationRequest(HttpServletRequest request) {
        return sessions.loadAuthorizationRequest(request);
    }

    @Override
    public void saveAuthorizationRequest(OAuth2AuthorizationRequest authorization,
                                         HttpServletRequest request, HttpServletResponse response) {
        String[] web = request.getParameterValues("web");
        if (authorization != null && supportsDevPreview() && web != null && web.length == 1 && "dev".equals(web[0])) {
            authorization = OAuth2AuthorizationRequest.from(authorization)
                    .attributes(attributes -> attributes.put(DEV_LOGIN, true))
                    .build();
        }
        sessions.saveAuthorizationRequest(authorization, request, response);
    }

    @Override
    public OAuth2AuthorizationRequest removeAuthorizationRequest(HttpServletRequest request, HttpServletResponse response) {
        // Spring이 세션과 state를 대조해 꺼낸 요청의 표식만 이번 콜백으로 전달한다.
        OAuth2AuthorizationRequest authorization = sessions.removeAuthorizationRequest(request, response);
        if (authorization != null && Boolean.TRUE.equals(authorization.getAttribute(DEV_LOGIN))) {
            request.setAttribute(DEV_LOGIN, true);
        }
        return authorization;
    }
}

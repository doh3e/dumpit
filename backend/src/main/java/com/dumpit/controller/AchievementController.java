package com.dumpit.controller;

import com.dumpit.dto.AchievementsResponse;
import com.dumpit.entity.User;
import com.dumpit.repository.UserRepository;
import com.dumpit.service.AchievementService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.core.user.OAuth2User;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping
@RequiredArgsConstructor
public class AchievementController {

    private final UserRepository userRepository;
    private final AchievementService achievementService;

    @GetMapping("/me/achievements")
    public ResponseEntity<AchievementsResponse> getAchievements(
            @AuthenticationPrincipal OAuth2User principal) {
        User user = resolveUser(principal);
        if (user == null) return ResponseEntity.status(401).build();
        return ResponseEntity.ok(achievementService.evaluate(user.getUserId()));
    }

    private User resolveUser(OAuth2User principal) {
        if (principal == null) return null;
        String email = principal.getAttribute("email");
        return userRepository.findByEmail(email)
                .filter(User::isActive)
                .orElse(null);
    }
}

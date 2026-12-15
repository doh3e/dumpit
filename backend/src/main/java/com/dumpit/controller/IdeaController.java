package com.dumpit.controller;

import java.util.List;
import java.util.UUID;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.core.user.OAuth2User;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.dumpit.dto.IdeaBulkRequest;
import com.dumpit.dto.IdeaExtractConfirmRequest;
import com.dumpit.dto.IdeaExtractRequest;
import com.dumpit.dto.IdeaRequest;
import com.dumpit.dto.IdeaResponse;
import com.dumpit.dto.IdeaUpdateRequest;
import com.dumpit.entity.Idea;
import com.dumpit.entity.Task;
import com.dumpit.service.IdeaService;
import com.dumpit.service.OpenAiService;

import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;

@RestController
@RequestMapping("/ideas")
@RequiredArgsConstructor
public class IdeaController {

    private final IdeaService ideaService;

    @GetMapping
    public ResponseEntity<List<IdeaResponse>> getIdeas(@AuthenticationPrincipal OAuth2User principal) {
        List<Idea> ideas = ideaService.getIdeas(principal.getAttribute("email"));
        return ResponseEntity.ok(ideas.stream().map(IdeaResponse::from).toList());
    }

    public record TaskIdeaSource(String parentTitle) {}

    @GetMapping("/task-source/{taskId}")
    public ResponseEntity<TaskIdeaSource> getTaskSource(
            @AuthenticationPrincipal OAuth2User principal,
            @PathVariable UUID taskId) {
        String title = ideaService.getParentTitleForTask(principal.getAttribute("email"), taskId);
        return ResponseEntity.ok(new TaskIdeaSource(title));
    }

    @PostMapping
    public ResponseEntity<IdeaResponse> createIdea(
            @AuthenticationPrincipal OAuth2User principal,
            @Valid @RequestBody IdeaRequest request) {
        Idea idea = ideaService.createIdea(
                principal.getAttribute("email"),
                request.title(),
                request.content(),
                request.pinned(),
                request.category(),
                request.parentIdeaId()
        );
        return ResponseEntity.status(HttpStatus.CREATED).body(IdeaResponse.from(idea));
    }

    @PostMapping("/bulk")
    public ResponseEntity<List<IdeaResponse>> createIdeasFromLines(
            @AuthenticationPrincipal OAuth2User principal,
            @Valid @RequestBody IdeaBulkRequest request) {
        List<Idea> ideas = ideaService.createIdeasFromLines(
                principal.getAttribute("email"),
                request.rawText(),
                request.category(),
                request.parentIdeaId()
        );
        return ResponseEntity.status(HttpStatus.CREATED).body(ideas.stream().map(IdeaResponse::from).toList());
    }

    @PatchMapping("/{ideaId}")
    public ResponseEntity<IdeaResponse> updateIdea(
            @AuthenticationPrincipal OAuth2User principal,
            @PathVariable UUID ideaId,
            @Valid @RequestBody IdeaUpdateRequest request) {
        Idea idea = ideaService.updateIdea(
                principal.getAttribute("email"),
                ideaId,
                request.title(),
                request.content(),
                request.pinned(),
                request.category(),
                request.parentIdeaId()
        );
        return ResponseEntity.ok(IdeaResponse.from(idea));
    }

    @PutMapping("/{ideaId}/sticker")
    public ResponseEntity<IdeaResponse> updateSticker(
            @AuthenticationPrincipal OAuth2User principal,
            @PathVariable UUID ideaId,
            @RequestBody StickerRequest request) {
        Idea idea = ideaService.updateSticker(principal.getAttribute("email"), ideaId, request.code());
        return ResponseEntity.ok(IdeaResponse.from(idea));
    }

    public record StickerRequest(String code) {}

    @PostMapping("/{ideaId}/convert-to-task")
    public ResponseEntity<?> convertToTask(
            @AuthenticationPrincipal OAuth2User principal,
            @PathVariable UUID ideaId) {
        Task task = ideaService.convertToTask(principal.getAttribute("email"), ideaId);
        return ResponseEntity.status(HttpStatus.CREATED).body(com.dumpit.dto.TaskResponse.from(task));
    }

    @PostMapping("/ai-extract")
    public ResponseEntity<OpenAiService.IdeaExtractResult> extractIdeas(
            @AuthenticationPrincipal OAuth2User principal,
            @Valid @RequestBody IdeaExtractRequest request) {
        return ResponseEntity.ok(ideaService.extractIdeas(
                principal.getAttribute("email"),
                request.rawText()
        ));
    }

    @PostMapping("/ai-extract/confirm")
    public ResponseEntity<List<IdeaResponse>> confirmExtractedIdeas(
            @AuthenticationPrincipal OAuth2User principal,
            @Valid @RequestBody IdeaExtractConfirmRequest request) {
        List<Idea> ideas = ideaService.confirmExtractedIdeas(
                principal.getAttribute("email"),
                request.ideas()
        );
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ideas.stream().map(IdeaResponse::from).toList());
    }

    @DeleteMapping("/{ideaId}")
    public ResponseEntity<Void> deleteIdea(
            @AuthenticationPrincipal OAuth2User principal,
            @PathVariable UUID ideaId) {
        ideaService.deleteIdea(principal.getAttribute("email"), ideaId);
        return ResponseEntity.noContent().build();
    }
}

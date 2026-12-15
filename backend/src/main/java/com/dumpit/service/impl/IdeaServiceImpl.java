package com.dumpit.service.impl;

import com.dumpit.common.SnapshotText;
import com.dumpit.dto.IdeaExtractConfirmRequest;
import com.dumpit.entity.Idea;
import com.dumpit.entity.Task;
import com.dumpit.entity.User;
import com.dumpit.exception.BadRequestException;
import com.dumpit.exception.ForbiddenException;
import com.dumpit.exception.NotFoundException;
import com.dumpit.repository.IdeaRepository;
import com.dumpit.repository.TaskRepository;
import com.dumpit.repository.UserRepository;
import com.dumpit.service.AchievementService;
import com.dumpit.service.ActivityLogService;
import com.dumpit.service.AiUsageService;
import com.dumpit.service.DeadlineNudgeService;
import com.dumpit.service.IdeaService;
import com.dumpit.service.OpenAiService;
import com.dumpit.service.ShopService;
import com.dumpit.service.UserSettingsService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class IdeaServiceImpl implements IdeaService {

    private final IdeaRepository ideaRepository;
    private final TaskRepository taskRepository;
    private final UserRepository userRepository;
    private final DeadlineNudgeService deadlineNudgeService;
    private final ActivityLogService activityLogService;
    private final AiUsageService aiUsageService;
    private final OpenAiService openAiService;
    private final ShopService shopService;
    private final UserSettingsService userSettingsService;
    private final AchievementService achievementService;

    @Override
    @Transactional(readOnly = true)
    public List<Idea> getIdeas(String email) {
        return ideaRepository.findByUserAndDeletedAtIsNullOrderByPinnedDescUpdatedAtDesc(findUser(email));
    }

    @Override
    @Transactional(readOnly = true)
    public String getParentTitleForTask(String email, UUID taskId) {
        return ideaRepository.findParentTitleForTask(email, taskId).orElse(null);
    }

    @Override
    @Transactional
    public Idea createIdea(String email, String title, String content, Boolean pinned,
                           Task.Category category, UUID parentIdeaId) {
        User user = findUser(email);
        Idea parent = findParentIdea(user, parentIdeaId);
        Idea idea = Idea.of(user, title.trim(), trimToNull(content));
        idea.update(null, null, pinned, categoryOrDefault(category, parent), parent);

        Idea saved = ideaRepository.save(idea);
        activityLogService.record(user, "IDEA_CREATED", "IDEA", saved.getIdeaId(), null, snapshot(saved));
        ideaRepository.flush();
        achievementService.evaluateQuietly(user.getUserId());
        return saved;
    }

    @Override
    @Transactional
    public List<Idea> createIdeasFromLines(String email, String rawText, Task.Category category, UUID parentIdeaId) {
        User user = findUser(email);
        Idea parent = findParentIdea(user, parentIdeaId);
        List<Idea> created = new ArrayList<>();

        for (String line : rawText.split("\\R")) {
            String title = normalizeLineTitle(line);
            if (title == null) continue;

            Idea idea = Idea.of(user, title, null);
            idea.update(null, null, false, categoryOrDefault(category, parent), parent);
            Idea saved = ideaRepository.save(idea);
            activityLogService.record(user, "IDEA_CREATED", "IDEA", saved.getIdeaId(), null, snapshot(saved));
            created.add(saved);
        }

        if (!created.isEmpty()) {
            ideaRepository.flush();
            achievementService.evaluateQuietly(user.getUserId());
        }
        return created;
    }

    @Override
    @Transactional
    public Idea updateIdea(String email, UUID ideaId, String title, String content, Boolean pinned,
                           Task.Category category, UUID parentIdeaId) {
        Idea idea = findOwnedIdea(email, ideaId);
        // 클라이언트가 저장 시 기존 category를 그대로 재전송하므로 레거시 ROUTINE 아이디어의 같은 값은 통과시킨다
        if (category == Task.Category.ROUTINE && idea.getCategory() != Task.Category.ROUTINE) {
            throw new BadRequestException("루틴은 카테고리로 고를 수 없어요.");
        }
        Idea parent = findParentIdea(idea.getUser(), parentIdeaId);
        if (parent != null && parent.getIdeaId().equals(idea.getIdeaId())) {
            throw new BadRequestException("아이디어는 자기 자신을 상위 아이디어로 둘 수 없어요.");
        }
        if (parent != null && isDescendant(parent, idea)) {
            throw new BadRequestException("하위 아이디어를 상위 아이디어로 지정할 수 없어요.");
        }

        Map<String, Object> before = snapshot(idea);
        idea.update(trimToNull(title), content, pinned, category, parent);
        Idea saved = ideaRepository.save(idea);
        activityLogService.record(idea.getUser(), "IDEA_UPDATED", "IDEA", saved.getIdeaId(), before, snapshot(saved));
        return saved;
    }

    @Override
    @Transactional
    public Idea updateSticker(String email, UUID ideaId, String code) {
        Idea idea = findOwnedIdea(email, ideaId);
        if (code != null) {
            shopService.assertOwnsSticker(idea.getUser(), code);
        }
        // before 스냅샷까지는 idea가 아직 영속 상태 — parentIdea/convertedTask 지연 프록시가
        // 여기서 미리 초기화되어야 컨텍스트 클리어 후에도 LazyInitializationException 없이 읽힌다.
        Map<String, Object> before = snapshot(idea);

        // 벌크 업데이트로 sticker_code만 갱신 (updated_at은 건드리지 않음).
        // idea는 이 시점까지 dirty 상태가 아니므로 auto-flush가 걸려도 no-op.
        // clearAutomatically=true라 실행 후 영속성 컨텍스트가 비워지고 idea는 detach된다.
        ideaRepository.updateStickerCode(idea.getIdeaId(), code);

        // idea는 이제 detach 상태 — 필드만 메모리에서 맞춰서 응답/로그에 반영 (save 호출 없음 = updated_at 불변).
        idea.updateSticker(code);
        Map<String, Object> after = snapshot(idea);
        activityLogService.record(idea.getUser(), "IDEA_STICKER_UPDATED", "IDEA", idea.getIdeaId(), before, after);
        return idea;
    }

    @Override
    @Transactional
    public Task convertToTask(String email, UUID ideaId) {
        Idea idea = findOwnedIdea(email, ideaId);
        if (idea.getConvertedTask() != null && idea.getConvertedTask().getDeletedAt() == null) {
            return idea.getConvertedTask();
        }

        Map<String, Object> before = snapshot(idea);
        Task task = Task.of(idea.getUser(), idea.getTitle(), idea.getContent(), null, null);
        aiUsageService.consume(email, AiUsageService.UsageType.TASK_PRIORITY);
        OpenAiService.PriorityResult priority =
                openAiService.scorePriority(idea.getTitle(), idea.getContent(), null, null,
                        userSettingsService.aiMemory(email));
        task.setAiPriorityScore(priority.score());
        task.setCategory((idea.getCategory() != Task.Category.OTHER && idea.getCategory() != Task.Category.ROUTINE)
                ? idea.getCategory()
                : parseCategory(priority.category()));

        Task saved = taskRepository.save(task);
        deadlineNudgeService.index(saved);
        activityLogService.record(idea.getUser(), "TASK_CREATED", "TASK", saved.getTaskId(), null, taskSnapshot(saved));

        idea.markConverted(saved);
        ideaRepository.save(idea);
        activityLogService.record(idea.getUser(), "IDEA_CONVERTED", "IDEA", idea.getIdeaId(), before, snapshot(idea));
        return saved;
    }

    @Override
    @Transactional
    public OpenAiService.IdeaExtractResult extractIdeas(String email, String rawText) {
        // 고정 5점 (브레인 덤프와 동일)
        aiUsageService.consume(email, AiUsageService.UsageType.IDEA_EXTRACT);
        return openAiService.extractIdeas(rawText, userSettingsService.aiMemory(email));
    }

    @Override
    @Transactional
    public List<Idea> confirmExtractedIdeas(String email, List<IdeaExtractConfirmRequest.IdeaNodeInput> nodes) {
        User user = findUser(email);
        List<Idea> allSaved = new ArrayList<>();
        for (IdeaExtractConfirmRequest.IdeaNodeInput node : nodes) {
            saveNodeRecursive(user, node, null, allSaved);
        }
        if (!allSaved.isEmpty()) {
            ideaRepository.flush();
            achievementService.evaluateQuietly(user.getUserId());
        }
        return allSaved;
    }

    private void saveNodeRecursive(User user, IdeaExtractConfirmRequest.IdeaNodeInput node,
                                   Idea parent, List<Idea> allSaved) {
        if (node.title() == null || node.title().isBlank()) return;
        Idea idea = Idea.of(user, node.title().trim(), trimToNull(node.content()));
        idea.update(null, null, false, parseCategory(node.category()), parent);
        Idea saved = ideaRepository.save(idea);
        activityLogService.record(user, "IDEA_CREATED", "IDEA", saved.getIdeaId(), null, snapshot(saved));
        allSaved.add(saved);
        if (node.children() != null) {
            for (IdeaExtractConfirmRequest.IdeaNodeInput child : node.children()) {
                saveNodeRecursive(user, child, saved, allSaved);
            }
        }
    }

    @Override
    @Transactional
    public void deleteIdea(String email, UUID ideaId) {
        Idea idea = findOwnedIdea(email, ideaId);
        if (ideaRepository.existsByParentIdeaAndDeletedAtIsNull(idea)) {
            throw new BadRequestException("하위 아이디어를 먼저 삭제해주세요.");
        }

        Map<String, Object> before = snapshot(idea);
        idea.markDeleted();
        Idea saved = ideaRepository.save(idea);
        activityLogService.record(idea.getUser(), "IDEA_DELETED", "IDEA", saved.getIdeaId(), before, snapshot(saved));
    }

    private Idea findOwnedIdea(String email, UUID ideaId) {
        Idea idea = ideaRepository.findActiveById(ideaId)
                .orElseThrow(() -> new NotFoundException("아이디어를 찾을 수 없습니다."));

        if (!idea.getUser().getEmail().equals(email)) {
            throw new ForbiddenException("이 아이디어에 접근할 권한이 없습니다.");
        }

        return idea;
    }

    private User findUser(String email) {
        return userRepository.findByEmail(email)
                .orElseThrow(() -> new NotFoundException("사용자를 찾을 수 없습니다."));
    }

    private Idea findParentIdea(User user, UUID parentIdeaId) {
        if (parentIdeaId == null) return null;
        Idea parent = ideaRepository.findActiveById(parentIdeaId)
                .orElseThrow(() -> new NotFoundException("상위 아이디어를 찾을 수 없습니다."));
        if (!parent.getUser().getUserId().equals(user.getUserId())) {
            throw new ForbiddenException("이 아이디어에 접근할 권한이 없습니다.");
        }
        return parent;
    }

    private String trimToNull(String value) {
        if (value == null) return null;
        String trimmed = value.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }

    private Task.Category categoryOrDefault(Task.Category category, Idea parent) {
        if (category == null && parent != null) category = parent.getCategory();
        return category != null && category != Task.Category.ROUTINE ? category : Task.Category.OTHER;
    }

    private Task.Category parseCategory(String raw) {
        if (raw == null || raw.isBlank()) return Task.Category.OTHER;
        try {
            Task.Category category = Task.Category.valueOf(raw.trim().toUpperCase());
            return category == Task.Category.ROUTINE ? Task.Category.OTHER : category;
        } catch (IllegalArgumentException e) {
            return Task.Category.OTHER;
        }
    }

    private String normalizeLineTitle(String value) {
        if (value == null) return null;
        String title = value.trim()
                .replaceFirst("^[-*]\\s+", "")
                .replaceFirst("^\\d+[.)]\\s+", "")
                .trim();
        if (title.isEmpty()) return null;
        return title.length() > 200 ? title.substring(0, 200) : title;
    }

    private boolean isDescendant(Idea candidateParent, Idea idea) {
        Idea cursor = candidateParent.getParentIdea();
        while (cursor != null) {
            if (cursor.getIdeaId().equals(idea.getIdeaId())) return true;
            cursor = cursor.getParentIdea();
        }
        return false;
    }

    private Map<String, Object> snapshot(Idea idea) {
        Map<String, Object> values = new LinkedHashMap<>();
        values.put("ideaId", idea.getIdeaId());
        SnapshotText.putMasked(values, "title", idea.getTitle());
        SnapshotText.putMasked(values, "content", idea.getContent());
        values.put("category", idea.getCategory());
        values.put("pinned", idea.getPinned());
        values.put("parentIdeaId", idea.getParentIdea() != null ? idea.getParentIdea().getIdeaId() : null);
        values.put("convertedTaskId", idea.getConvertedTask() != null ? idea.getConvertedTask().getTaskId() : null);
        values.put("convertedAt", idea.getConvertedAt());
        values.put("stickerCode", idea.getStickerCode());
        values.put("deletedAt", idea.getDeletedAt());
        return values;
    }

    private Map<String, Object> taskSnapshot(Task task) {
        Map<String, Object> values = new LinkedHashMap<>();
        values.put("taskId", task.getTaskId());
        SnapshotText.putMasked(values, "title", task.getTitle());
        SnapshotText.putMasked(values, "description", task.getDescription());
        values.put("status", task.getStatus());
        values.put("category", task.getCategory());
        values.put("deadline", task.getDeadline());
        values.put("estimatedMinutes", task.getEstimatedMinutes());
        values.put("aiPriorityScore", task.getAiPriorityScore());
        values.put("deletedAt", task.getDeletedAt());
        return values;
    }
}

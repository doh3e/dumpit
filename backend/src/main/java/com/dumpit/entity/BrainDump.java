package com.dumpit.entity;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import org.hibernate.annotations.ColumnDefault;
import org.hibernate.annotations.ColumnTransformer;
import org.hibernate.annotations.CreationTimestamp;

import java.time.LocalDateTime;
import java.util.UUID;

@Entity
@Table(name = "brain_dumps", uniqueConstraints = @UniqueConstraint(
        name = "uk_brain_dumps_user_request", columnNames = {"user_id", "client_request_id"}))
@Getter
@NoArgsConstructor
public class BrainDump {

    public enum Status { PENDING, ANALYZED, FAILED }

    public enum Stage { CLASSIFIED, EXTRACTING, EXTRACTED, EXTRACT_FAILED, CONFIRMED }

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    @Column(name = "dump_id")
    private UUID dumpId;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "user_id", nullable = false)
    private User user;

    @Column(nullable = false, columnDefinition = "TEXT")
    private String rawText;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private Status status = Status.PENDING;

    @CreationTimestamp
    private LocalDateTime createdAt;

    private LocalDateTime deletedAt;

    /** NULL = 구 경로 행 */
    @Enumerated(EnumType.STRING)
    @Column(length = 20)
    private Stage stage;

    @Column(columnDefinition = "jsonb")
    @ColumnTransformer(write = "?::jsonb")
    private String segments;

    /** {"items":[...],"truncated":bool} */
    @Column(columnDefinition = "jsonb")
    @ColumnTransformer(write = "?::jsonb")
    private String items;

    // 빈 DB에서는 V16이 건너뛰어지고 ddl-auto가 열을 만들므로 DEFAULT 0도 여기서 정해야 한다
    @Column(nullable = false)
    @ColumnDefault("0")
    private int extractAttempts = 0;

    private LocalDateTime extractStartedAt;

    @Column(name = "client_request_id")
    private UUID clientRequestId;

    public static BrainDump of(User user, String rawText) {
        BrainDump dump = new BrainDump();
        dump.user = user;
        dump.rawText = rawText;
        return dump;
    }

    public static BrainDump classified(User user, String text, String segmentsJson, UUID clientRequestId) {
        BrainDump dump = of(user, text);
        dump.status = Status.ANALYZED;
        dump.stage = Stage.CLASSIFIED;
        dump.segments = segmentsJson;
        dump.clientRequestId = clientRequestId;
        return dump;
    }

    public void markAnalyzed() {
        this.status = Status.ANALYZED;
    }

    public void markFailed() {
        this.status = Status.FAILED;
    }

    public void anonymizeAndDelete() {
        this.rawText = "";
        this.deletedAt = LocalDateTime.now();
    }
}

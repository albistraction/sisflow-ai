package io.snortexware.sisflow.entities;

import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.UuidGenerator;

import java.time.OffsetDateTime;
import java.time.LocalDate;
import java.math.BigDecimal;
import java.util.HashSet;
import java.util.Set;
import java.util.UUID;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
@Entity
@Table(name = "tickets")
public class Ticket {

    @Id
    @UuidGenerator
    @Column(columnDefinition = "uuid", updatable = false, nullable = false)
    private UUID id;

    @Column(name = "code", nullable = false, unique = true)
    private Long code;

    @Column(name = "title", nullable = false)
    private String title;

    @Column(name = "description", columnDefinition = "TEXT")
    private String description;

    @Column(name = "private_notes", columnDefinition = "TEXT")
    @com.fasterxml.jackson.annotation.JsonIgnore
    private String privateNotes;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "status_id")
    private TicketStatusConfig status;

    @Enumerated(EnumType.STRING)
    @Column(name = "priority", nullable = false)
    private Priority priority;

    @Enumerated(EnumType.STRING)
    @Column(name = "type", nullable = false)
    private TicketType type;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "customer_id", nullable = false)
    private Customer customer;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "created_by", nullable = false)
    private UserProfile createdBy;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "assigned_to")
    private UserProfile assignedTo;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "sla_id", nullable = false)
    private Sla sla;

    @ManyToMany
    @JoinTable(
        name = "ticket_categories",
        joinColumns = @JoinColumn(name = "ticket_id"),
        inverseJoinColumns = @JoinColumn(name = "category_id")
    )
    @Builder.Default
    private Set<Category> categories = new HashSet<>();

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "group_id")
    private AgentGroup group;


    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "priority_id")
    private TicketPriorityConfig priorityConfig;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "type_id")
    private TicketTypeConfig typeConfig;

    @ManyToMany
    @JoinTable(
        name = "ticket_knowledge_base",
        joinColumns = @JoinColumn(name = "ticket_id"),
        inverseJoinColumns = @JoinColumn(name = "article_id")
    )
    @Builder.Default
    private Set<KnowledgeBase> linkedArticles = new HashSet<>();

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "project_id")
    private Project project;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "sprint_id")
    private Sprint sprint;

    @ManyToOne(fetch = FetchType.LAZY) @JoinColumn(name="team_id") private Team team;
    @Enumerated(EnumType.STRING) @Column(name="work_item_kind",nullable=false) @Builder.Default private WorkItemKind workItemKind=WorkItemKind.TASK;
    @Column(name="card_color",length=7) private String cardColor;
    @Column(name="card_icon",length=50) private String cardIcon;
    @Column(name="rank",nullable=false) @Builder.Default private BigDecimal rank=BigDecimal.valueOf(1000);
    @Enumerated(EnumType.STRING) @Column(name="severity") private Severity severity;
    @Enumerated(EnumType.STRING) @Column(name="impact") private Impact impact;
    @Column(name="environment_name") private String environmentName;
    @Column(name="reproduction_steps",columnDefinition="TEXT") private String reproductionSteps;
    @Column(name="acceptance_criteria",columnDefinition="TEXT") private String acceptanceCriteria;
    @Column(name="resolution_summary",columnDefinition="TEXT") private String resolutionSummary;
    @Column(name="first_response_at") private OffsetDateTime firstResponseAt;
    @Column(name="waiting_customer_at") private OffsetDateTime waitingCustomerAt;
    @Column(name="sla_paused_at") private OffsetDateTime slaPausedAt;
    @Column(name="sla_paused_minutes",nullable=false) @Builder.Default private Long slaPausedMinutes=0L;
    @Column(name="escalated_at") private OffsetDateTime escalatedAt;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "parent_id")
    @com.fasterxml.jackson.annotation.JsonIgnoreProperties({"parent", "labels", "categories", "linkedArticles"})
    private Ticket parent;

    @ManyToMany
    @JoinTable(name = "ticket_labels", joinColumns = @JoinColumn(name = "ticket_id"), inverseJoinColumns = @JoinColumn(name = "label_id"))
    @Builder.Default
    private Set<Label> labels = new HashSet<>();

    @Column(name = "story_points") private Integer storyPoints;
    @Column(name = "board_order", nullable = false) @Builder.Default private BigDecimal boardOrder = BigDecimal.valueOf(1000);
    @Column(name = "due_date") private LocalDate dueDate;
    @Column(name = "start_date") private LocalDate startDate;
    @Column(name = "estimate_minutes") private Integer estimateMinutes;
    @Enumerated(EnumType.STRING) @Column(name = "health", nullable = false) @Builder.Default private Health health = Health.ON_TRACK;
    @Column(name = "archived_at") private OffsetDateTime archivedAt;
    @Column(name = "source_branch") private String sourceBranch;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "system_id")
    private System system;

    @Column(name = "github_pull_request_url")
    private String githubPullRequestUrl;

    @Column(name = "visibility", nullable = false)
    @Builder.Default
    private String visibility = "PROJECT";

    @Column(name = "created_at", updatable = false)
    private OffsetDateTime createdAt;

    @Column(name = "updated_at")
    private OffsetDateTime updatedAt;

    @Column(name = "closed_at")
    private OffsetDateTime closedAt;

    /** Linked item in an external tracker (Azure DevOps): kept in sync both ways. */
    @Column(name = "external_source", length = 20) private String externalSource;
    @Column(name = "external_id", length = 100) private String externalId;
    @Column(name = "external_url", length = 1000) private String externalUrl;
    @Column(name = "external_connection_id") private UUID externalConnectionId;
    @Column(name = "external_state", length = 100) private String externalState;
    @Column(name = "external_synced_at") private OffsetDateTime externalSyncedAt;
    @Column(name = "external_type", length = 100) private String externalType;
    @Column(name = "external_assignee_name", length = 255) private String externalAssigneeName;
    @Column(name = "external_assignee_email", length = 255) private String externalAssigneeEmail;
    /** Every field of the external item (reference name → value), as JSON. */
    @Column(name = "external_fields", columnDefinition = "text") @com.fasterxml.jackson.annotation.JsonRawValue
    @ToString.Exclude private String externalFields;
    /** Links of the external item (parent, children, related, pull requests…), as a JSON array. */
    @Column(name = "external_relations", columnDefinition = "text") @com.fasterxml.jackson.annotation.JsonRawValue
    @ToString.Exclude private String externalRelations;

    /** Status when loaded, to detect moves that must be sent to the external tracker. */
    @Transient @com.fasterxml.jackson.annotation.JsonIgnore @ToString.Exclude @EqualsAndHashCode.Exclude
    private UUID loadedStatusId;
    /** Set by the sync itself so pulled changes are not pushed back. */
    @Transient @com.fasterxml.jackson.annotation.JsonIgnore @ToString.Exclude @EqualsAndHashCode.Exclude
    private boolean externalSyncing;

    @PostLoad void onLoad() { loadedStatusId = status == null ? null : status.getId(); }

    public enum Priority {
        low, medium, high, critical
    }

    public enum TicketType {
        bug, support, improvement
    }

    public enum Health { ON_TRACK, AT_RISK, OFF_TRACK }
    public enum WorkItemKind { INITIATIVE, EPIC, FEATURE, STORY, TASK, BUG, INCIDENT, REQUEST, CHANGE }
    public enum Severity { SEV1, SEV2, SEV3, SEV4 }
    public enum Impact { EXTENSIVE, SIGNIFICANT, MODERATE, MINOR }

    @PreUpdate void onUpdate() {
        updatedAt = OffsetDateTime.now();
        UUID now = status == null ? null : status.getId();
        if (externalConnectionId != null && !externalSyncing && now != null && !now.equals(loadedStatusId))
            TicketEvents.statusChanged(id, now);
        loadedStatusId = now;
    }
}

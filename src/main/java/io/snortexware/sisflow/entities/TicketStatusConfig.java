package io.snortexware.sisflow.entities;

import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.UuidGenerator;

import java.util.UUID;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
@Entity
@Table(name = "ticket_statuses")
public class TicketStatusConfig {

    @Id
    @UuidGenerator
    @Column(columnDefinition = "uuid", updatable = false, nullable = false)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "tenant_id", nullable = false)
    @com.fasterxml.jackson.annotation.JsonIgnore
    private Tenant tenant;

    @Column(name = "name", nullable = false)
    private String name;

    @Column(name = "color", length = 7, nullable = false)
    private String color;

    @Column(name = "is_default", nullable = false)
    private boolean isDefault;

    @Column(name = "is_closed", nullable = false)
    private boolean isClosed;

    @Column(name = "sort_order", nullable = false)
    private int sortOrder;

    @Column(name = "wip_limit") private Integer wipLimit;
    @ManyToOne(fetch=FetchType.LAZY) @JoinColumn(name="team_id") private Team team;
    @Column(length=50) private String icon;
    @Column(name="card_color",length=7) private String cardColor;
    @Column(name="pause_sla",nullable=false) @Builder.Default private Boolean pauseSla=false;
    @Enumerated(EnumType.STRING) @Column(name = "category", nullable = false) @Builder.Default private Category category = Category.STARTED;
    public enum Category { BACKLOG, UNSTARTED, STARTED, COMPLETED, CANCELED }
}

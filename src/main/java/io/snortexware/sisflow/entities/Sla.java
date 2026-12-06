package io.snortexware.sisflow.entities;

import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.UuidGenerator;

import java.util.UUID;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
@Entity
@Table(name = "slas")
public class Sla {

    @Id
    @UuidGenerator
    @Column(columnDefinition = "uuid", updatable = false, nullable = false)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "tenant_id", nullable = false)
    @JsonIgnore
    private Tenant tenant;

    @Column(name = "name", nullable = false)
    private String name;

    @Column(name = "response_time_hours", nullable = false)
    private Integer responseTimeHours;

    @Column(name = "resolution_time_hours", nullable = false)
    private Integer resolutionTimeHours;
    @Column(name="first_response_minutes",nullable=false) private Integer firstResponseMinutes;
    @Column(name="resolution_minutes",nullable=false) private Integer resolutionMinutes;
    @Column(name="business_hours_only",nullable=false) @Builder.Default private Boolean businessHoursOnly=false;
    @Column(name="auto_escalate_percent",nullable=false) @Builder.Default private Integer autoEscalatePercent=80;
    @Column(name="priority_rules",columnDefinition="TEXT",nullable=false) @Builder.Default private String priorityRules="{}";
}

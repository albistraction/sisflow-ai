package io.snortexware.sisflow.dto;

import io.snortexware.sisflow.entities.Ticket;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.PositiveOrZero;
import jakarta.validation.constraints.Size;
import jakarta.validation.constraints.Pattern;
import lombok.Data;

import java.util.UUID;
import java.time.LocalDate;

@Data
public class CreateTicketRequest {

    @NotBlank
    @Size(max = 240)
    private String title;

    @Size(max = 100000) private String description;

    @NotNull
    private Ticket.Priority priority;

    @NotNull
    private Ticket.TicketType type;

    private UUID customerId;

    private UUID slaId;
    private UUID projectId;
    private UUID sprintId;
    private UUID parentId;
    private UUID assignedToId;
    @PositiveOrZero private Integer storyPoints;
    @PositiveOrZero private Integer estimateMinutes;
    private LocalDate startDate;
    private LocalDate dueDate;
    private Ticket.Health health;
    private Ticket.WorkItemKind workItemKind;
    private Ticket.Severity severity;
    private Ticket.Impact impact;
    private UUID teamId;
    @Pattern(regexp = "^#[0-9A-Fa-f]{6}$") private String cardColor;
    @Size(max = 40) private String cardIcon;
    @Size(max = 120) private String environmentName;
    @Size(max = 100000) private String reproductionSteps;
    @Size(max = 100000) private String acceptanceCriteria;
}

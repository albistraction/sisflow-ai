package io.snortexware.sisflow.dto;

import io.snortexware.sisflow.entities.Ticket;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import jakarta.validation.constraints.Positive;
import lombok.Data;

import java.util.UUID;

@Data
public class UpdateTicketRequest {

    @NotBlank
    @Size(max = 240)
    private String title;

    @Positive private Long code; // optional override — validated for uniqueness in service

    @Size(max = 100000) private String description;

    @Size(max = 100000) private String privateNotes;

    @NotNull
    private Ticket.Priority priority;

    @NotNull
    private Ticket.TicketType type;

    @NotNull
    private UUID statusId;

    @NotNull
    private UUID customerId;

    @NotNull
    private UUID slaId;
}

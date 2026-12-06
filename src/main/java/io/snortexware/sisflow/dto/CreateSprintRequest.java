package io.snortexware.sisflow.dto;

import jakarta.validation.constraints.NotBlank;
import lombok.Data;
import java.time.LocalDate;
import java.util.UUID;

@Data
public class CreateSprintRequest {
    @NotBlank private String name;
    private String goal;
    private UUID projectId;
    private UUID teamId;
    private LocalDate startsAt;
    private LocalDate endsAt;
}

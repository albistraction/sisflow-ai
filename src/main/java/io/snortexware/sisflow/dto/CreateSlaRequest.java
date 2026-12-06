package io.snortexware.sisflow.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Max;
import lombok.Data;

@Data
public class CreateSlaRequest {

    @NotBlank
    private String name;

    @NotNull
    private Integer responseTimeHours;

    @NotNull
    private Integer resolutionTimeHours;

    @Min(1) @Max(100)
    private Integer autoEscalatePercent;
}

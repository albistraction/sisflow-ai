package io.snortexware.sisflow.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Max;
import lombok.Data;

@Data
public class UpdateSlaRequest {

    @NotBlank
    private String name;

    @NotNull
    @Positive
    private Integer responseTimeHours;

    @NotNull
    @Positive
    private Integer resolutionTimeHours;

    @Min(1) @Max(100)
    private Integer autoEscalatePercent;
}

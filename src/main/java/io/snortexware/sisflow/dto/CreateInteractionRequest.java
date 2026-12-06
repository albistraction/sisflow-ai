package io.snortexware.sisflow.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.Data;

@Data
public class CreateInteractionRequest {

    @NotBlank
    @Size(max = 50000)
    private String message;

    private boolean isInternal;
}

package io.snortexware.sisflow.dto;

import jakarta.validation.constraints.*;
import lombok.Data;

import java.util.UUID;

@Data
public class RegisterJenkinsJobRequest {
    @NotNull private UUID connectionId;
    @NotBlank @Size(max = 500) private String fullName;
    @NotBlank @Size(max = 150) private String displayName;
    @Size(max = 255) private String defaultBranch;
}

package io.snortexware.sisflow.dto;

import jakarta.validation.constraints.*;
import lombok.Data;
import java.util.UUID;

@Data
public class CreateJenkinsConnectionRequest {
    @NotNull private UUID projectId;
    @NotBlank @Size(max = 120) private String name;
    @NotBlank @Size(max = 1000) @Pattern(regexp = "https?://.*", message = "baseUrl must use HTTP or HTTPS")
    private String baseUrl;
    @NotBlank @Size(max = 255) private String username;
    @NotBlank @Size(max = 10000) private String apiToken;
    @Size(min = 32, max = 10000) private String webhookSecret;
}

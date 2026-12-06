package io.snortexware.sisflow.dto;

import io.snortexware.sisflow.entities.ScmIntegration;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import jakarta.validation.constraints.Pattern;
import lombok.Data;
import java.util.UUID;

@Data
public class CreateScmIntegrationRequest {
    @NotNull private ScmIntegration.Provider provider;
    private UUID projectId;
    @Size(max = 500) @Pattern(regexp = "^https://.*$", message = "baseUrl must use HTTPS") private String baseUrl;
    @NotBlank @Size(max = 200) private String repositoryOwner;
    @NotBlank @Size(max = 200) private String repositoryName;
    @Size(max = 10000) private String accessToken;
    @NotBlank @Size(min = 32, max = 10000) private String webhookSecret;
}

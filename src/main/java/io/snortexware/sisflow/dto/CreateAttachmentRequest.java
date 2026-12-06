package io.snortexware.sisflow.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.PositiveOrZero;
import jakarta.validation.constraints.Size;
import lombok.Data;

@Data
public class CreateAttachmentRequest {
    @NotBlank
    @Size(max = 255)
    private String fileName;
    @NotBlank
    @Pattern(regexp = "^(?:https?://[^/]+)?/files/attachments/[A-Za-z0-9._-]+$")
    private String fileUrl;
    @PositiveOrZero private Long fileSize;
    @Size(max = 120) private String mimeType;
}

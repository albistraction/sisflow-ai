package io.snortexware.sisflow.dto;

import jakarta.validation.constraints.NotBlank;
import lombok.Data;
import io.snortexware.sisflow.entities.TicketStatusConfig;
import java.util.UUID;

@Data
public class CreateTicketStatusRequest {

    @NotBlank
    private String name;

    @NotBlank
    private String color;

    private boolean isDefault;

    private boolean isClosed;

    private int sortOrder;
    private Integer wipLimit;
    private TicketStatusConfig.Category category;
    private UUID teamId;
    private String icon;
    private String cardColor;
    private Boolean pauseSla;
}

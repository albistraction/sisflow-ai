package io.snortexware.sisflow.dto;

import jakarta.validation.constraints.NotNull;
import lombok.Data;
import java.math.BigDecimal;
import java.util.UUID;

@Data
public class MoveWorkItemRequest {
    @NotNull private UUID statusId;
    private UUID sprintId;
    private BigDecimal boardOrder;
}

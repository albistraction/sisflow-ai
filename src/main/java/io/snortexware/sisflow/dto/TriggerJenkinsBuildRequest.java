package io.snortexware.sisflow.dto;

import jakarta.validation.constraints.Size;
import lombok.Data;

import java.util.*;

@Data
public class TriggerJenkinsBuildRequest {
    @Size(max = 40) private Map<@Size(max = 120) String, @Size(max = 4000) String> parameters = Map.of();
    @Size(max = 100) private List<UUID> workItemIds = List.of();
}

package io.snortexware.sisflow.config;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

class Jackson2TreeBridgeConfigTest {

    record Dto(String name, JsonNode steps) { }

    private final JsonMapper mapper = buildMapper();

    private static JsonMapper buildMapper() {
        JsonMapper.Builder b = JsonMapper.builder();
        new Jackson2TreeBridgeConfig().jackson2TreeBridge().customize(b);
        return b.build();
    }

    @Test
    void writesJackson2TreesAsPlainJson() {
        ObjectNode node = new ObjectMapper().createObjectNode().put("id", "r1");
        node.putObject("ado").put("workItemId", 7);
        assertThat(mapper.writeValueAsString(node)).isEqualTo("{\"id\":\"r1\",\"ado\":{\"workItemId\":7}}");
        assertThat(mapper.writeValueAsString(Map.of("n", node))).isEqualTo("{\"n\":{\"id\":\"r1\",\"ado\":{\"workItemId\":7}}}");
    }

    @Test
    void readsJackson2TreesFromRequestBodies() {
        Dto dto = mapper.readValue("{\"name\":\"w\",\"steps\":[{\"type\":\"AGENT\"}]}", Dto.class);
        assertThat(dto.steps().isArray()).isTrue();
        assertThat(dto.steps().get(0).path("type").asText()).isEqualTo("AGENT");
        assertThat(mapper.readValue("{\"name\":\"w\",\"steps\":null}", Dto.class).steps()).isNull();
    }
}

package io.snortexware.sisflow.config;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import org.springframework.boot.jackson.autoconfigure.JsonMapperBuilderCustomizer;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import tools.jackson.core.JsonGenerator;
import tools.jackson.core.JsonParser;
import tools.jackson.databind.DeserializationContext;
import tools.jackson.databind.SerializationContext;
import tools.jackson.databind.ValueDeserializer;
import tools.jackson.databind.ValueSerializer;
import tools.jackson.databind.module.SimpleModule;

/**
 * Spring Boot 4 writes HTTP bodies with Jackson 3 (tools.jackson), while parts of the code (AI pipeline, ADO client)
 * build trees with Jackson 2 (com.fasterxml). Without this bridge Jackson 3 serializes a Jackson 2 JsonNode as a bean
 * ({"nodeType":"OBJECT","array":false,...}) and cannot read one from a request body.
 */
@Configuration
public class Jackson2TreeBridgeConfig {

    private static final ObjectMapper JACKSON2 = new ObjectMapper();

    @Bean
    JsonMapperBuilderCustomizer jackson2TreeBridge() {
        SimpleModule module = new SimpleModule("jackson2-tree-bridge");
        module.addSerializer(com.fasterxml.jackson.databind.JsonNode.class, new ValueSerializer<>() {
            @Override
            public void serialize(com.fasterxml.jackson.databind.JsonNode value, JsonGenerator gen, SerializationContext ctxt) {
                gen.writeRawValue(value.toString());
            }
        });
        module.addDeserializer(com.fasterxml.jackson.databind.JsonNode.class, new TreeDeserializer<>(com.fasterxml.jackson.databind.JsonNode.class));
        module.addDeserializer(ObjectNode.class, new TreeDeserializer<>(ObjectNode.class));
        module.addDeserializer(ArrayNode.class, new TreeDeserializer<>(ArrayNode.class));
        return builder -> builder.addModule(module);
    }

    private static final class TreeDeserializer<T extends com.fasterxml.jackson.databind.JsonNode> extends ValueDeserializer<T> {
        private final Class<T> type;

        TreeDeserializer(Class<T> type) { this.type = type; }

        @Override
        public T deserialize(JsonParser p, DeserializationContext ctxt) {
            String json = ctxt.readTree(p).toString();
            try {
                com.fasterxml.jackson.databind.JsonNode node = JACKSON2.readTree(json);
                if (!type.isInstance(node)) {
                    return ctxt.reportInputMismatch(type, "Expected %s", type.getSimpleName());
                }
                return type.cast(node);
            } catch (com.fasterxml.jackson.core.JsonProcessingException e) {
                return ctxt.reportInputMismatch(type, "Invalid JSON: %s", e.getOriginalMessage());
            }
        }

        @Override
        public T getNullValue(DeserializationContext ctxt) { return null; }
    }
}

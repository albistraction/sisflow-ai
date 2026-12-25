package io.snortexware.sisflow.config;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.snortexware.sisflow.entities.Project;
import org.junit.jupiter.api.Test;
import org.springframework.data.redis.serializer.SerializationException;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

class EntitySkippingSerializerTest {
    private final RedisCacheConfig.EntitySkippingSerializer serializer = new RedisCacheConfig.EntitySkippingSerializer(new ObjectMapper());

    /** GET /projects/{id} answered 500 on the second read: the cached entity came back as a LinkedHashMap. */
    @Test
    void refusesEntities() {
        assertThrows(SerializationException.class, () -> serializer.serialize(new Project()));
    }

    @Test
    void stillCachesOtherValues() {
        assertEquals(List.of("a"), serializer.deserialize(serializer.serialize(List.of("a"))));
        assertEquals(Map.of("k", true), serializer.deserialize(serializer.serialize(Map.of("k", true))));
    }
}

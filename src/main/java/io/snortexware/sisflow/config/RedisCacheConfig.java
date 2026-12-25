package io.snortexware.sisflow.config;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.cache.CacheManager;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.data.redis.cache.RedisCacheConfiguration;
import org.springframework.data.redis.cache.RedisCacheManager;
import org.springframework.data.redis.connection.RedisConnectionFactory;
import org.springframework.data.redis.serializer.GenericJackson2JsonRedisSerializer;
import org.springframework.data.redis.serializer.RedisSerializationContext;

import java.time.Duration;

@Configuration
@lombok.extern.slf4j.Slf4j
public class RedisCacheConfig implements org.springframework.cache.annotation.CachingConfigurer {

    private final ObjectMapper objectMapper;

    public RedisCacheConfig(ObjectMapper objectMapper) {
        this.objectMapper = objectMapper;
    }

    @Bean
    RedisCacheConfiguration redisCacheConfiguration() {
        return baseConfiguration(Duration.ofMinutes(10));
    }

    @Bean
    CacheManager cacheManager(RedisConnectionFactory redisConnectionFactory) {
        return RedisCacheManager.builder(redisConnectionFactory)
                .cacheDefaults(baseConfiguration(Duration.ofMinutes(10)))
                .withCacheConfiguration("permissions", baseConfiguration(Duration.ofMinutes(15)))
                .withCacheConfiguration("roles", baseConfiguration(Duration.ofMinutes(15)))
                .withCacheConfiguration("rolePermissions", baseConfiguration(Duration.ofMinutes(15)))
                .withCacheConfiguration("userPermissions", baseConfiguration(Duration.ofMinutes(5)))
                .withCacheConfiguration("userRoles", baseConfiguration(Duration.ofMinutes(5)))
                .withCacheConfiguration("ticketConfigs", baseConfiguration(Duration.ofMinutes(30)))
                .withCacheConfiguration("agentGroups", baseConfiguration(Duration.ofMinutes(10)))
                .withCacheConfiguration("knowledgeBase", baseConfiguration(Duration.ofMinutes(10)))
                .withCacheConfiguration("ticketKnowledgeBase", baseConfiguration(Duration.ofMinutes(10)))
                .withCacheConfiguration("customers", baseConfiguration(Duration.ofMinutes(10)))
                .withCacheConfiguration("projects", baseConfiguration(Duration.ofMinutes(10)))
                .withCacheConfiguration("systems", baseConfiguration(Duration.ofMinutes(10)))
                .withCacheConfiguration("githubConfigurations", baseConfiguration(Duration.ofMinutes(10)))
                .withCacheConfiguration("slas", baseConfiguration(Duration.ofMinutes(30)))
                .withCacheConfiguration("customerAccesses", baseConfiguration(Duration.ofMinutes(5)))
                .build();
    }

    /**
     * The cache stores plain JSON, so an entity would come back as a Map and break the caller (ClassCastException).
     * On the JVM a Hibernate proxy inside the entity usually made the write fail first; a native executable has no such
     * proxies. Refusing the write keeps one behaviour in both: errorHandler() logs it and the database answers.
     */
    static final class EntitySkippingSerializer extends GenericJackson2JsonRedisSerializer {
        EntitySkippingSerializer(ObjectMapper mapper) { super(mapper); }

        @Override
        public byte[] serialize(Object value) {
            if (value != null && org.springframework.core.annotation.AnnotationUtils
                    .findAnnotation(value.getClass(), jakarta.persistence.Entity.class) != null) {
                throw new org.springframework.data.redis.serializer.SerializationException("Entities are not cached: " + value.getClass().getSimpleName());
            }
            return super.serialize(value);
        }
    }

    private RedisCacheConfiguration baseConfiguration(Duration ttl) {
        GenericJackson2JsonRedisSerializer serializer = new EntitySkippingSerializer(objectMapper.copy());

        return RedisCacheConfiguration.defaultCacheConfig()
                .entryTtl(ttl)
                .disableCachingNullValues()
                .serializeValuesWith(RedisSerializationContext.SerializationPair.fromSerializer(serializer));
    }

    /**
     * The cache is an optimization, never a dependency: several cached results are JPA entities whose lazy
     * associations (Hibernate proxies) cannot be serialized to Redis. A failed get/put/evict is logged and the
     * request continues against the database instead of returning HTTP 500.
     */
    @Override
    public org.springframework.cache.interceptor.CacheErrorHandler errorHandler() {
        return new org.springframework.cache.interceptor.CacheErrorHandler() {
            @Override public void handleCacheGetError(RuntimeException e, org.springframework.cache.Cache cache, Object key) {
                log.warn("Cache get failed [{}]: {}", cache.getName(), rootMessage(e));
                try { cache.evict(key); } catch (RuntimeException ignored) { }
            }
            @Override public void handleCachePutError(RuntimeException e, org.springframework.cache.Cache cache, Object key, Object value) {
                log.warn("Cache put skipped [{}]: {}", cache.getName(), rootMessage(e));
            }
            @Override public void handleCacheEvictError(RuntimeException e, org.springframework.cache.Cache cache, Object key) {
                log.warn("Cache evict failed [{}]: {}", cache.getName(), rootMessage(e));
            }
            @Override public void handleCacheClearError(RuntimeException e, org.springframework.cache.Cache cache) {
                log.warn("Cache clear failed [{}]: {}", cache.getName(), rootMessage(e));
            }
        };
    }

    private static String rootMessage(Throwable e) {
        Throwable root = e;
        while (root.getCause() != null && root.getCause() != root) root = root.getCause();
        String msg = root.getMessage() == null ? root.getClass().getSimpleName() : root.getMessage();
        return msg.length() > 200 ? msg.substring(0, 200) : msg;
    }
}

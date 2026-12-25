package io.snortexware.sisflow.config;

import org.springframework.aot.hint.MemberCategory;
import org.springframework.aot.hint.RuntimeHints;
import org.springframework.aot.hint.RuntimeHintsRegistrar;
import org.springframework.core.io.Resource;
import org.springframework.core.io.support.PathMatchingResourcePatternResolver;
import org.springframework.core.type.classreading.CachingMetadataReaderFactory;
import org.springframework.core.type.classreading.MetadataReaderFactory;

import java.io.IOException;
import java.io.UncheckedIOException;

/**
 * Reflection the native executable needs and that Spring's ahead-of-time processing cannot see: JSON payloads that are
 * bound by hand (RabbitMQ, ObjectMapper), jjwt's internal classes (created by name) and third-party JSON models.
 * Runs only at build time (mvn -Pnative); it has no effect on the JVM image.
 */
public class NativeRuntimeHints implements RuntimeHintsRegistrar {

    private static final String[] PACKAGES = {
            "io.snortexware.sisflow",
            "db.migration",
            "io.jsonwebtoken.impl",
            "io.jsonwebtoken.jackson.io",
            "com.luciad.imageio.webp",
            "net.coobird.thumbnailator"
    };

    /** Looked up by name (Class.forName) inside Spring AMQP's Jackson 2 converter. */
    private static final String[] TYPES = {
            "com.fasterxml.jackson.datatype.jdk8.Jdk8Module",
            "com.fasterxml.jackson.datatype.jsr310.JavaTimeModule",
            "com.fasterxml.jackson.module.paramnames.ParameterNamesModule",
            // Hibernate creates arrays of the id types when it loads several entities at once.
            "java.util.UUID[]", "java.lang.Long[]", "java.lang.Integer[]", "java.lang.String[]",

    };

    @Override
    public void registerHints(RuntimeHints hints, ClassLoader classLoader) {
        PathMatchingResourcePatternResolver resolver = new PathMatchingResourcePatternResolver(classLoader);
        MetadataReaderFactory metadata = new CachingMetadataReaderFactory(resolver);
        try {
            for (String pkg : PACKAGES) {
                for (Resource resource : resolver.getResources("classpath*:" + pkg.replace('.', '/') + "/**/*.class")) {
                    String name = metadata.getMetadataReader(resource).getClassMetadata().getClassName();
                    // Generated bean definitions and lambdas-only helpers are not data.
                    if (name.contains("__") && !name.startsWith("db.migration")) continue;
                    register(hints, classLoader, name);
                }
            }
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
        for (String type : TYPES) register(hints, classLoader, type);
        // WebP codec of uploaded images: a JNI library unpacked from the jar at run time.
        hints.resources().registerPattern("native/linux/64/libwebp-imageio.so");
    }

    private static void register(RuntimeHints hints, ClassLoader classLoader, String type) {
        hints.reflection().registerTypeIfPresent(classLoader, type,
                MemberCategory.INVOKE_DECLARED_CONSTRUCTORS,
                MemberCategory.INVOKE_DECLARED_METHODS,
                MemberCategory.ACCESS_DECLARED_FIELDS);
    }
}

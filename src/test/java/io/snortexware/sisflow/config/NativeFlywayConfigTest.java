package io.snortexware.sisflow.config;

import org.junit.jupiter.api.Test;
import org.springframework.core.io.Resource;
import org.springframework.core.io.support.PathMatchingResourcePatternResolver;

import java.util.Arrays;
import java.util.Set;
import java.util.stream.Collectors;

import static org.junit.jupiter.api.Assertions.assertEquals;

class NativeFlywayConfigTest {

    /** A Java migration missing from the list only fails in the native executable, at boot, against a migrated database. */
    @Test
    void listsEveryJavaMigration() throws Exception {
        Set<String> onClasspath = Arrays.stream(new PathMatchingResourcePatternResolver().getResources("classpath*:db/migration/*.class"))
                .map(Resource::getFilename).filter(n -> !n.contains("$")).map(n -> n.replace(".class", "")).collect(Collectors.toSet());
        Set<String> listed = Arrays.stream(NativeFlywayConfig.javaMigrations())
                .map(m -> m.getClass().getSimpleName()).collect(Collectors.toSet());
        assertEquals(onClasspath, listed);
    }
}

package io.snortexware.sisflow.config;

import db.migration.V027__seed_bootstrap_admin;
import org.flywaydb.core.api.migration.JavaMigration;
import org.springframework.boot.flyway.autoconfigure.FlywayConfigurationCustomizer;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.NativeDetector;

/**
 * Flyway finds Java migrations by scanning the classpath, which a native executable does not have. Without this, a
 * database that already ran them is refused at boot ("applied migration not resolved locally") and a new one skips them.
 * On the JVM the scan still finds them, and registering them twice would be an error.
 */
@Configuration(proxyBeanMethods = false)
public class NativeFlywayConfig {

    /** Every class in db.migration must be here; NativeFlywayConfigTest checks it. */
    static JavaMigration[] javaMigrations() {
        return new JavaMigration[]{new V027__seed_bootstrap_admin()};
    }

    @Bean
    FlywayConfigurationCustomizer nativeJavaMigrations() {
        return configuration -> {
            if (NativeDetector.inNativeImage()) configuration.javaMigrations(javaMigrations());
        };
    }
}

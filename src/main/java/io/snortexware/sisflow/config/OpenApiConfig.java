package io.snortexware.sisflow.config;

import io.swagger.v3.oas.models.Components;
import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.info.Contact;
import io.swagger.v3.oas.models.info.Info;
import io.swagger.v3.oas.models.security.SecurityRequirement;
import io.swagger.v3.oas.models.security.SecurityScheme;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/** Runtime API catalog. Enable it only for trusted operators with SWAGGER_ENABLED=true. */
@Configuration
public class OpenApiConfig {
    @Bean
    OpenAPI sisFlowOpenApi() {
        return new OpenAPI()
                .info(new Info()
                        .title("SisFlow API")
                        .version("1.0")
                        .description("Multi-tenant work management, support, timesheet and delivery API. "
                                + "All authenticated resources are scoped to the tenant in the signed token.")
                        .contact(new Contact().name("SisFlow operators")))
                .components(new Components()
                        .addSecuritySchemes("bearerAuth", new SecurityScheme()
                                .type(SecurityScheme.Type.HTTP).scheme("bearer").bearerFormat("JWT"))
                        .addSecuritySchemes("cookieAuth", new SecurityScheme()
                                .type(SecurityScheme.Type.APIKEY).in(SecurityScheme.In.COOKIE).name("sisflow_access")))
                .addSecurityItem(new SecurityRequirement().addList("bearerAuth"))
                .addSecurityItem(new SecurityRequirement().addList("cookieAuth"));
    }
}

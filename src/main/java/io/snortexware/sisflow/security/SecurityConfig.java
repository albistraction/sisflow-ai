package io.snortexware.sisflow.security;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpStatus;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;

@Configuration
public class SecurityConfig {

    private final JwtAuthFilter jwtAuthFilter;
    private final LocalhostOnlyFilter localhostOnlyFilter;
    private final TenantIsolationFilter tenantIsolationFilter;
    private final ApiRateLimitFilter apiRateLimitFilter;
    private final IdempotencyFilter idempotencyFilter;
    private final BrowserRequestOriginFilter browserRequestOriginFilter;
    private final EndpointPolicyFilter endpointPolicyFilter;
    private final AgentTokenAuthFilter agentTokenAuthFilter;

    @Value("${cors.allowed.origins}")
    private String allowedOrigins;

    public SecurityConfig(JwtAuthFilter jwtAuthFilter, LocalhostOnlyFilter localhostOnlyFilter,
                         TenantIsolationFilter tenantIsolationFilter, ApiRateLimitFilter apiRateLimitFilter,
                         IdempotencyFilter idempotencyFilter, BrowserRequestOriginFilter browserRequestOriginFilter,
                         EndpointPolicyFilter endpointPolicyFilter, AgentTokenAuthFilter agentTokenAuthFilter) {
        this.jwtAuthFilter = jwtAuthFilter;
        this.localhostOnlyFilter = localhostOnlyFilter;
        this.tenantIsolationFilter = tenantIsolationFilter;
        this.apiRateLimitFilter = apiRateLimitFilter;
        this.idempotencyFilter = idempotencyFilter;
        this.browserRequestOriginFilter = browserRequestOriginFilter;
        this.endpointPolicyFilter = endpointPolicyFilter;
        this.agentTokenAuthFilter = agentTokenAuthFilter;
    }

    @Bean
    public BCryptPasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder();
    }

    @Value("${cors.allowed.origin-patterns:}")
    private String allowedOriginPatterns;

    @Bean
    public SecurityFilterChain securityFilterChain(HttpSecurity http) throws Exception {

        return http
                .csrf(AbstractHttpConfigurer::disable)
                .headers(headers -> headers
                        .contentSecurityPolicy(csp -> csp.policyDirectives("default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"))
                        .frameOptions(frame -> frame.deny())
                        .xssProtection(xss -> {})
                        .contentTypeOptions(cto -> {})
                )
                .cors(cors -> cors.configurationSource(request -> {
                    var config = new org.springframework.web.cors.CorsConfiguration();
                    config.setAllowedOrigins(java.util.Arrays.asList(allowedOrigins.split(",")));
                    if (!allowedOriginPatterns.isBlank())
                        config.setAllowedOriginPatterns(java.util.Arrays.asList(allowedOriginPatterns.split(",")));
                    config.setAllowedMethods(java.util.List.of("GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"));
                    config.setAllowedHeaders(java.util.List.of("X-Forwarded-Host", "Authorization", "Content-Type", "X-Requested-With", "Idempotency-Key"));
                    config.setAllowCredentials(true);
                    return config;
                }))
                .exceptionHandling(ex -> ex
                        .authenticationEntryPoint((request, response, authException) ->
                                GlobalExceptionHandler.writeError(response, HttpStatus.UNAUTHORIZED, ErrorCode.UNAUTHORIZED))
                        .accessDeniedHandler((request, response, accessDeniedException) ->
                                GlobalExceptionHandler.writeError(response, HttpStatus.FORBIDDEN, ErrorCode.FORBIDDEN))
                )
                .sessionManagement(sm -> sm.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .authorizeHttpRequests(auth -> auth
                        .requestMatchers("/health", "/tenants/branding", "/swagger-ui/**", "/v3/api-docs/**", "/github/webhook", "/integrations/webhooks/**", "/jenkins/webhooks/**", "/internal/files/download/**").permitAll()
                        // Public documentation pages: read-only, only what a project published (KbPublicController).
                        .requestMatchers(org.springframework.http.HttpMethod.GET, "/public/kb/**").permitAll()
                        .anyRequest().authenticated()
                )
                .addFilterBefore(localhostOnlyFilter,
                        org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter.class)
                .addFilterBefore(jwtAuthFilter,
                        org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter.class)
                .addFilterBefore(agentTokenAuthFilter, JwtAuthFilter.class)
                .addFilterAfter(tenantIsolationFilter, JwtAuthFilter.class)
                .addFilterAfter(browserRequestOriginFilter, TenantIsolationFilter.class)
                .addFilterAfter(endpointPolicyFilter, BrowserRequestOriginFilter.class)
                .addFilterAfter(idempotencyFilter, EndpointPolicyFilter.class)
                .addFilterAfter(apiRateLimitFilter, IdempotencyFilter.class)
                .build();
    }
}

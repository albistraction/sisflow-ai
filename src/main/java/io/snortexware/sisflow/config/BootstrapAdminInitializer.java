package io.snortexware.sisflow.config;

import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.text.Normalizer;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

/**
 * Makes the operator-provisioned admin (BOOTSTRAP_ADMIN_EMAIL / BOOTSTRAP_ADMIN_PASSWORD) usable on every boot, idempotently:
 * creates the account if missing, gives it a workspace (tenant + defaults) and marks the e-mail as confirmed.
 *
 * The account is created by whoever controls the deployment secrets, so an e-mail round-trip proves nothing — and it used
 * to be impossible anyway: the old sender stored the raw confirmation token while auth-service looks tokens up by SHA-256,
 * and the V027 seed created the user without a tenant, which the API rejects.
 */
@Slf4j
@Component
public class BootstrapAdminInitializer implements ApplicationRunner {
    private final JdbcTemplate jdbc;
    private final BCryptPasswordEncoder passwordEncoder;
    private final String email;
    private final String password;
    private final String name;
    private final String organization;

    public BootstrapAdminInitializer(JdbcTemplate jdbc, BCryptPasswordEncoder passwordEncoder,
                                     @Value("${BOOTSTRAP_ADMIN_EMAIL:}") String email,
                                     @Value("${BOOTSTRAP_ADMIN_PASSWORD:}") String password,
                                     @Value("${BOOTSTRAP_ADMIN_NAME:Admin}") String name,
                                     @Value("${BOOTSTRAP_ORGANIZATION_NAME:SisFlow}") String organization) {
        this.jdbc = jdbc;
        this.passwordEncoder = passwordEncoder;
        this.email = email == null ? "" : email.trim().toLowerCase(Locale.ROOT);
        this.password = password == null ? "" : password;
        this.name = name;
        this.organization = organization;
    }

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        if (email.isBlank()) return;

        List<UUID> ids = jdbc.queryForList("SELECT id FROM users WHERE lower(email) = ?", UUID.class, email);
        UUID userId;
        if (ids.isEmpty()) {
            if (password.length() < 12) {
                log.warn("BOOTSTRAP_ADMIN_PASSWORD missing or shorter than 12 characters; bootstrap admin not created");
                return;
            }
            userId = UUID.randomUUID();
            jdbc.update("INSERT INTO users (id, email, password_hash, name, role, type, email_confirmed, created_at) " +
                    "VALUES (?, ?, ?, ?, 'admin', 'admin', true, now())", userId, email, passwordEncoder.encode(password), name);
            jdbc.update("INSERT INTO user_roles (id, user_id, role_id, is_active, assigned_at, created_at) " +
                    "SELECT gen_random_uuid(), ?, id, true, now(), now() FROM roles WHERE is_active = true " +
                    "ORDER BY hierarchy_level DESC LIMIT 1 ON CONFLICT (user_id, role_id) DO NOTHING", userId);
            log.info("Bootstrap admin created: {}", email);
        } else {
            userId = ids.get(0);
        }

        UUID tenantId = jdbc.queryForObject("SELECT tenant_id FROM users WHERE id = ?", UUID.class, userId);
        if (tenantId == null) {
            tenantId = createWorkspace(userId);
            jdbc.update("UPDATE users SET tenant_id = ?, type = 'admin', role = 'admin' WHERE id = ?", tenantId, userId);
            log.info("Bootstrap admin {} attached to new workspace \"{}\"", email, organization);
        }

        int confirmed = jdbc.update("UPDATE users SET email_confirmed = true WHERE id = ? AND email_confirmed = false", userId);
        if (confirmed > 0) {
            jdbc.update("UPDATE email_confirmation_tokens SET used = true WHERE user_id = ? AND used = false", userId);
            log.info("Bootstrap admin e-mail marked as confirmed: {}", email);
        }
    }

    /** Same defaults auth-service creates on self-service sign-up (WorkspaceBootstrapService). */
    private UUID createWorkspace(UUID ownerId) {
        UUID tenantId = UUID.randomUUID();
        String base = slug(organization);
        String domain = base;
        for (int i = 2; Boolean.TRUE.equals(jdbc.queryForObject("SELECT EXISTS(SELECT 1 FROM tenants WHERE domain = ?)", Boolean.class, domain)); i++) {
            domain = base + "-" + i;
        }
        jdbc.update("INSERT INTO tenants (id, name, domain, status, created_at) VALUES (?, ?, ?, 'active', now())", tenantId, organization, domain);
        jdbc.update("INSERT INTO user_roles(id,user_id,role_id,is_active,assigned_at,created_at) SELECT gen_random_uuid(),?,id,true,now(),now() FROM roles WHERE code='tenant_admin' ON CONFLICT(user_id,role_id) DO NOTHING", ownerId);
        jdbc.update("INSERT INTO customers(id,tenant_id,name,document,status,created_at) VALUES (?,?,?,?,'active',now())", UUID.randomUUID(), tenantId, organization, "WORKSPACE-" + tenantId);
        jdbc.update("INSERT INTO slas(id,tenant_id,name,response_time_hours,resolution_time_hours,created_at) VALUES (?,?, 'Standard',8,72,now())", UUID.randomUUID(), tenantId);
        jdbc.update("INSERT INTO ticket_statuses(id,tenant_id,name,color,is_default,is_closed,sort_order,category) VALUES (?,?, 'Backlog','#64748B',true,false,0,'BACKLOG'),(?,?, 'Ready','#2563EB',false,false,10,'UNSTARTED'),(?,?, 'In progress','#F59E0B',false,false,20,'STARTED'),(?,?, 'Review','#8B5CF6',false,false,30,'STARTED'),(?,?, 'Done','#10B981',false,true,40,'COMPLETED')",
                UUID.randomUUID(), tenantId, UUID.randomUUID(), tenantId, UUID.randomUUID(), tenantId, UUID.randomUUID(), tenantId, UUID.randomUUID(), tenantId);
        jdbc.update("INSERT INTO ticket_priorities(id,tenant_id,name,color,sla_multiplier,sort_order,created_at) VALUES (?,?, 'Low','#94A3B8',1.5,10,now()),(?,?, 'Medium','#3B82F6',1.0,20,now()),(?,?, 'High','#F97316',0.75,30,now()),(?,?, 'Critical','#DC2626',0.5,40,now())",
                UUID.randomUUID(), tenantId, UUID.randomUUID(), tenantId, UUID.randomUUID(), tenantId, UUID.randomUUID(), tenantId);
        jdbc.update("INSERT INTO ticket_types(id,tenant_id,name,description,icon,created_at) VALUES (?,?, 'Improvement','Product or technical improvement','sparkles',now()),(?,?, 'Bug','Unexpected behavior','bug',now()),(?,?, 'Support','Customer or internal support','life-buoy',now())",
                UUID.randomUUID(), tenantId, UUID.randomUUID(), tenantId, UUID.randomUUID(), tenantId);
        return tenantId;
    }

    private static String slug(String value) {
        String s = Normalizer.normalize(value == null ? "" : value, Normalizer.Form.NFD).replaceAll("\\p{M}", "")
                .toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]+", "-").replaceAll("(^-|-$)", "");
        return s.isBlank() ? "workspace" : s.substring(0, Math.min(40, s.length()));
    }
}

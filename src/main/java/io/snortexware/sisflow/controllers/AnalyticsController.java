package io.snortexware.sisflow.controllers;
import io.snortexware.sisflow.security.TenantContext;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;
import java.sql.Date;
import java.time.LocalDate;
import java.util.*;

@RestController @RequestMapping("/analytics") @RequiredArgsConstructor
public class AnalyticsController {
    private final JdbcTemplate jdbc; private final TenantContext tenant;
    @GetMapping("/overview") public Map<String, Object> overview() {
        UUID id = tenant.getCurrentTenant(); Map<String, Object> out = new LinkedHashMap<>();
        String tenantJoin=" JOIN customers c ON c.id=t.customer_id ";
        out.put("openItems", scalar("SELECT count(*) FROM tickets t"+tenantJoin+"LEFT JOIN ticket_statuses s ON s.id=t.status_id WHERE c.tenant_id=? AND t.archived_at IS NULL AND coalesce(s.is_closed,false)=false", id));
        out.put("completedThisWeek", scalar("SELECT count(*) FROM tickets t"+tenantJoin+"JOIN ticket_statuses s ON s.id=t.status_id WHERE c.tenant_id=? AND s.is_closed=true AND t.updated_at >= date_trunc('week',now())", id));
        out.put("overdue", scalar("SELECT count(*) FROM tickets t"+tenantJoin+"LEFT JOIN ticket_statuses s ON s.id=t.status_id WHERE c.tenant_id=? AND t.due_date<current_date AND t.archived_at IS NULL AND coalesce(s.is_closed,false)=false", id));
        out.put("unassigned", scalar("SELECT count(*) FROM tickets t"+tenantJoin+"WHERE c.tenant_id=? AND t.assigned_to IS NULL AND t.archived_at IS NULL", id));
        out.put("pointsByStatus", jdbc.queryForList("SELECT s.name,s.color,count(t.id) items,coalesce(sum(t.story_points),0) points FROM ticket_statuses s LEFT JOIN tickets t ON t.status_id=s.id AND t.archived_at IS NULL LEFT JOIN customers c ON c.id=t.customer_id AND c.tenant_id=? WHERE s.tenant_id=? GROUP BY s.id,s.name,s.color,s.sort_order ORDER BY s.sort_order", id,id));
        out.put("weeklyThroughput", jdbc.queryForList("SELECT d::date day,(SELECT count(*) FROM tickets t JOIN customers c ON c.id=t.customer_id JOIN ticket_statuses s ON s.id=t.status_id WHERE c.tenant_id=? AND s.is_closed=true AND t.updated_at::date=d::date) completed FROM generate_series(current_date-interval '13 days',current_date,interval '1 day') d ORDER BY d", id));
        out.put("activeSprint", jdbc.queryForList("SELECT id,name,goal,starts_at,ends_at,committed_points,completed_points,committed_items,completed_items FROM sprints WHERE tenant_id=? AND state='ACTIVE' LIMIT 1", id).stream().findFirst().orElse(null));
        return out;
    }
    private Long scalar(String sql, UUID id) { return jdbc.queryForObject(sql, Long.class, id); }
}

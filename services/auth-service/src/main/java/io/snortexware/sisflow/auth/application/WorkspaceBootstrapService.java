package io.snortexware.sisflow.auth.application;

import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import java.util.UUID;

@Service @RequiredArgsConstructor
public class WorkspaceBootstrapService {
    private final JdbcTemplate jdbc;

    public void createDefaults(UUID tenantId, UUID ownerId, String organizationName) {
        jdbc.update("INSERT INTO user_roles(id,user_id,role_id,is_active,assigned_at,created_at) SELECT gen_random_uuid(),?,id,true,now(),now() FROM roles WHERE code='tenant_admin' ON CONFLICT(user_id,role_id) DO NOTHING", ownerId);
        UUID customerId = UUID.randomUUID();
        jdbc.update("INSERT INTO customers(id,tenant_id,name,document,status,created_at) VALUES (?,?,? ,?,'active',now())", customerId,tenantId,organizationName,"WORKSPACE-"+tenantId);
        jdbc.update("INSERT INTO slas(id,tenant_id,name,response_time_hours,resolution_time_hours,created_at) VALUES (?,?, 'Standard',8,72,now())",UUID.randomUUID(),tenantId);
        jdbc.update("INSERT INTO ticket_statuses(id,tenant_id,name,color,is_default,is_closed,sort_order,category) VALUES (?,?, 'Backlog','#64748B',true,false,0,'BACKLOG'),(?,?, 'Ready','#2563EB',false,false,10,'UNSTARTED'),(?,?, 'In progress','#F59E0B',false,false,20,'STARTED'),(?,?, 'Review','#8B5CF6',false,false,30,'STARTED'),(?,?, 'Done','#10B981',false,true,40,'COMPLETED')",UUID.randomUUID(),tenantId,UUID.randomUUID(),tenantId,UUID.randomUUID(),tenantId,UUID.randomUUID(),tenantId,UUID.randomUUID(),tenantId);
        jdbc.update("INSERT INTO ticket_priorities(id,tenant_id,name,color,sla_multiplier,sort_order,created_at) VALUES (?,?, 'Low','#94A3B8',1.5,10,now()),(?,?, 'Medium','#3B82F6',1.0,20,now()),(?,?, 'High','#F97316',0.75,30,now()),(?,?, 'Critical','#DC2626',0.5,40,now())",UUID.randomUUID(),tenantId,UUID.randomUUID(),tenantId,UUID.randomUUID(),tenantId,UUID.randomUUID(),tenantId);
        jdbc.update("INSERT INTO ticket_types(id,tenant_id,name,description,icon,created_at) VALUES (?,?, 'Improvement','Product or technical improvement','sparkles',now()),(?,?, 'Bug','Unexpected behavior','bug',now()),(?,?, 'Support','Customer or internal support','life-buoy',now())",UUID.randomUUID(),tenantId,UUID.randomUUID(),tenantId,UUID.randomUUID(),tenantId);
    }
}

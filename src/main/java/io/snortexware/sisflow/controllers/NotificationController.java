package io.snortexware.sisflow.controllers;
import io.snortexware.sisflow.entities.Notification;
import io.snortexware.sisflow.repositories.NotificationRepository;
import io.snortexware.sisflow.security.TenantContext;
import lombok.RequiredArgsConstructor;
import org.springframework.http.*;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import java.time.OffsetDateTime;
import java.util.*;

@RestController @RequestMapping("/notifications") @RequiredArgsConstructor
public class NotificationController {
    private final NotificationRepository notifications; private final TenantContext tenant;
    @GetMapping public List<Notification> list() { return notifications.findTop100ByUserIdAndTenantIdOrderByCreatedAtDesc(tenant.getCurrentUser(), tenant.getCurrentTenant()); }
    @GetMapping("/unread-count") public Map<String, Long> unread() { return Map.of("count", notifications.countByUserIdAndTenantIdAndReadAtIsNull(tenant.getCurrentUser(), tenant.getCurrentTenant())); }
    @PutMapping("/{id}/read") @Transactional public Notification read(@PathVariable UUID id) { Notification n = notifications.findByIdAndUserIdAndTenantId(id, tenant.getCurrentUser(), tenant.getCurrentTenant()).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND)); n.setReadAt(OffsetDateTime.now()); return notifications.save(n); }
    @PutMapping("/read-all") @Transactional public Map<String, Integer> readAll() { return Map.of("updated", notifications.markAllRead(tenant.getCurrentUser(), tenant.getCurrentTenant())); }
}

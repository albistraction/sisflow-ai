package io.snortexware.sisflow.repositories;

import io.snortexware.sisflow.entities.TimeEntry;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;
import java.time.LocalDate;
import java.util.Optional;

public interface TimeEntryRepository extends JpaRepository<TimeEntry, UUID> {
    List<TimeEntry> findByTicketId(UUID ticketId);
    List<TimeEntry> findByTicketIdOrderByCreatedAtAsc(UUID ticketId);

    @Query("SELECT COALESCE(SUM(t.hours), 0) FROM TimeEntry t WHERE t.ticket.id = :ticketId")
    BigDecimal sumHoursByTicketId(UUID ticketId);
    @Query("SELECT e FROM TimeEntry e WHERE e.user.id=:userId AND e.ticket.customer.tenant.id=:tenantId AND e.workDate BETWEEN :from AND :to ORDER BY e.workDate,e.createdAt")
    List<TimeEntry> findWeek(UUID userId,UUID tenantId,LocalDate from,LocalDate to);
    @Query("SELECT e FROM TimeEntry e WHERE e.id=:id AND e.user.id=:userId AND e.ticket.customer.tenant.id=:tenantId")
    Optional<TimeEntry> findOwned(UUID id,UUID userId,UUID tenantId);
}

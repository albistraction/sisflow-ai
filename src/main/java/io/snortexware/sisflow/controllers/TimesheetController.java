package io.snortexware.sisflow.controllers;
import io.snortexware.sisflow.dto.LogTimeRequest;
import io.snortexware.sisflow.entities.TimeEntry;
import io.snortexware.sisflow.services.TimeEntryService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.*;
import org.springframework.web.bind.annotation.*;
import java.time.*;
import java.time.temporal.TemporalAdjusters;
import java.util.*;

@RestController @RequestMapping("/timesheet") @RequiredArgsConstructor
public class TimesheetController {
    private final TimeEntryService service;
    public record QuickEntryRequest(@jakarta.validation.constraints.NotNull UUID ticketId,
        @jakarta.validation.constraints.NotNull @jakarta.validation.constraints.Positive @jakarta.validation.constraints.DecimalMax("24") java.math.BigDecimal hours,
        String description, @jakarta.validation.constraints.NotNull LocalDate workDate) {}
    @GetMapping("/week") public List<TimeEntry> week(@RequestParam(required = false) LocalDate start, @RequestParam(required = false) UUID userId) { LocalDate monday = start == null ? LocalDate.now().with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY)) : start; return service.week(userId, monday); }
    @PostMapping @ResponseStatus(HttpStatus.CREATED) public TimeEntry create(@Valid @RequestBody QuickEntryRequest request) { LogTimeRequest log = new LogTimeRequest(); log.setHours(request.hours()); log.setDescription(request.description()); log.setWorkDate(request.workDate()); return service.log(request.ticketId(), nullSafeCurrentUser(), log); }
    @PutMapping("/{id}") public TimeEntry update(@PathVariable UUID id, @Valid @RequestBody LogTimeRequest request) { return service.update(id, request); }
    @DeleteMapping("/{id}") @ResponseStatus(HttpStatus.NO_CONTENT) public void delete(@PathVariable UUID id) { service.deleteOwn(id); }
    private final io.snortexware.sisflow.security.TenantContext tenant;
    private UUID nullSafeCurrentUser() { return tenant.getCurrentUser(); }
}

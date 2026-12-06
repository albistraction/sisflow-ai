package io.snortexware.sisflow.controllers;

import io.snortexware.sisflow.entities.*;
import io.snortexware.sisflow.repositories.*;
import io.snortexware.sisflow.security.TenantContext;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import lombok.RequiredArgsConstructor;
import org.springframework.http.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import java.math.BigDecimal;
import java.util.*;

@RestController @RequestMapping("/teams") @RequiredArgsConstructor
public class TeamController {
 private final TeamRepository teams; private final TenantRepository tenants; private final UserProfileRepository users; private final ProjectRepository projects; private final TenantContext tenant; private final JdbcTemplate jdbc;
 public record TeamRequest(@NotBlank String name,String slug,String description,@Pattern(regexp="^#[0-9A-Fa-f]{6}$") String color,String icon,@Positive Integer defaultWipLimit){}
 public record MemberRequest(@NotNull UUID userId,String role,@PositiveOrZero BigDecimal capacityHours){}
 @GetMapping public List<Team> list(){return teams.findByTenantIdAndActiveTrueOrderByName(tenant.getCurrentTenant());}
 @PostMapping @Transactional @ResponseStatus(HttpStatus.CREATED) public Team create(@Valid @RequestBody TeamRequest r){UUID tid=tenant.getCurrentTenant();String slug=slug(r.slug()==null?r.name():r.slug());if(teams.existsByTenantIdAndSlug(tid,slug))throw new ResponseStatusException(HttpStatus.CONFLICT,"Team slug already exists");return teams.save(Team.builder().tenant(tenants.findById(tid).orElseThrow()).name(r.name().trim()).slug(slug).description(r.description()).color(r.color()==null?"#2563EB":r.color()).icon(r.icon()==null?"users":r.icon()).defaultWipLimit(r.defaultWipLimit()).build());}
 @PutMapping("/{id}") @Transactional public Team update(@PathVariable UUID id,@Valid @RequestBody TeamRequest r){Team t=get(id);t.setName(r.name().trim());t.setDescription(r.description());if(r.color()!=null)t.setColor(r.color());if(r.icon()!=null)t.setIcon(r.icon());t.setDefaultWipLimit(r.defaultWipLimit());return teams.save(t);}
 @DeleteMapping("/{id}") @Transactional @ResponseStatus(HttpStatus.NO_CONTENT) public void archive(@PathVariable UUID id){Team t=get(id);t.setActive(false);teams.save(t);}
 @GetMapping("/{id}/members") public List<Map<String,Object>> members(@PathVariable UUID id){get(id);return jdbc.queryForList("SELECT u.id,u.name,u.email,u.avatar_url,tm.role,tm.capacity_hours FROM team_members tm JOIN users u ON u.id=tm.user_id WHERE tm.team_id=? ORDER BY u.name",id);}
 @PutMapping("/{id}/members") @Transactional @ResponseStatus(HttpStatus.NO_CONTENT) public void add(@PathVariable UUID id,@Valid @RequestBody MemberRequest r){Team t=get(id);users.findByIdAndTenant_Id(r.userId(),tenant.getCurrentTenant()).orElseThrow(()->new ResponseStatusException(HttpStatus.NOT_FOUND));String role=r.role()==null?"MEMBER":r.role().toUpperCase(Locale.ROOT);if(!Set.of("LEAD","MAINTAINER","DEVELOPER","SUPPORT","MEMBER").contains(role))throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Invalid team role");jdbc.update("INSERT INTO team_members(team_id,user_id,role,capacity_hours) VALUES (?,?,?,?) ON CONFLICT(team_id,user_id) DO UPDATE SET role=excluded.role,capacity_hours=excluded.capacity_hours",t.getId(),r.userId(),role,r.capacityHours());}
 @DeleteMapping("/{id}/members/{userId}") @Transactional @ResponseStatus(HttpStatus.NO_CONTENT) public void remove(@PathVariable UUID id,@PathVariable UUID userId){get(id);jdbc.update("DELETE FROM team_members WHERE team_id=? AND user_id=?",id,userId);}
 @GetMapping("/{id}/projects") public List<Map<String,Object>> projects(@PathVariable UUID id){get(id);return jdbc.queryForList("SELECT p.id,p.project_key,p.name,p.color,p.icon,pt.role FROM project_teams pt JOIN projects p ON p.id=pt.project_id WHERE pt.team_id=? AND p.tenant_id=? ORDER BY p.name",id,tenant.getCurrentTenant());}
 @PutMapping("/{id}/projects/{projectId}") @Transactional @ResponseStatus(HttpStatus.NO_CONTENT) public void attachProject(@PathVariable UUID id,@PathVariable UUID projectId,@RequestParam(defaultValue="CONTRIBUTOR")String role){get(id);projects.findByIdAndTenantId(projectId,tenant.getCurrentTenant()).orElseThrow(()->new ResponseStatusException(HttpStatus.NOT_FOUND,"Project not found"));String normalized=role.toUpperCase(Locale.ROOT);if(!Set.of("OWNER","CONTRIBUTOR","SUPPORT","REVIEWER").contains(normalized))throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Invalid project team role");jdbc.update("INSERT INTO project_teams(project_id,team_id,role) VALUES (?,?,?) ON CONFLICT(project_id,team_id) DO UPDATE SET role=excluded.role",projectId,id,normalized);}
 @DeleteMapping("/{id}/projects/{projectId}") @Transactional @ResponseStatus(HttpStatus.NO_CONTENT) public void detachProject(@PathVariable UUID id,@PathVariable UUID projectId){get(id);jdbc.update("DELETE FROM project_teams WHERE team_id=? AND project_id=?",id,projectId);}
 private Team get(UUID id){return teams.findByIdAndTenantId(id,tenant.getCurrentTenant()).orElseThrow(()->new ResponseStatusException(HttpStatus.NOT_FOUND,"Team not found"));}
 private String slug(String value){String s=java.text.Normalizer.normalize(value,java.text.Normalizer.Form.NFD).replaceAll("\\p{M}","").toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]+","-").replaceAll("^-|-$","");if(s.isBlank())s="team-"+UUID.randomUUID().toString().substring(0,8);return s.substring(0,Math.min(80,s.length()));}
}

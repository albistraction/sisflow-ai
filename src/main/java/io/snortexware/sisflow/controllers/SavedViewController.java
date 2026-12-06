package io.snortexware.sisflow.controllers;
import io.snortexware.sisflow.entities.SavedView;
import io.snortexware.sisflow.repositories.*;
import io.snortexware.sisflow.security.TenantContext;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import lombok.RequiredArgsConstructor;
import org.springframework.http.*;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import java.util.*;
@RestController @RequestMapping("/views") @RequiredArgsConstructor
public class SavedViewController{
 private final SavedViewRepository views;private final TenantRepository tenants;private final UserProfileRepository profiles;private final TenantContext tenant;
 public record ViewRequest(@NotBlank String name,SavedView.Type viewType,String filtersJson,Boolean shared){}
 @GetMapping public List<SavedView> list(){return views.available(tenant.getCurrentTenant(),tenant.getCurrentUser());}
 @PostMapping @Transactional public ResponseEntity<SavedView> create(@Valid @RequestBody ViewRequest r){
  String filters=r.filtersJson()==null?"{}":r.filtersJson();try{new org.json.JSONObject(filters);}catch(Exception e){throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"filtersJson must be valid JSON");}
  SavedView v=SavedView.builder().tenant(tenants.findById(tenant.getCurrentTenant()).orElseThrow()).owner(profiles.findByIdAndTenant_Id(tenant.getCurrentUser(),tenant.getCurrentTenant()).orElseThrow()).name(r.name().trim()).viewType(r.viewType()==null?SavedView.Type.LIST:r.viewType()).filtersJson(filters).shared(Boolean.TRUE.equals(r.shared())).build();
  return ResponseEntity.status(HttpStatus.CREATED).body(views.save(v));}
 @DeleteMapping("/{id}") @Transactional public ResponseEntity<Void> delete(@PathVariable UUID id){SavedView v=views.findByIdAndTenantId(id,tenant.getCurrentTenant()).filter(x->x.getOwner().getId().equals(tenant.getCurrentUser())).orElseThrow(()->new ResponseStatusException(HttpStatus.NOT_FOUND));views.delete(v);return ResponseEntity.noContent().build();}
}

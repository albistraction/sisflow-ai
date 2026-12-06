package io.snortexware.sisflow.repositories;

import io.snortexware.sisflow.entities.KnowledgeBase;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface KnowledgeBaseRepository extends JpaRepository<KnowledgeBase, UUID> {
    List<KnowledgeBase> findByIsPublished(boolean isPublished);
    List<KnowledgeBase> findByCategoryId(UUID categoryId);
    List<KnowledgeBase> findByIsPublishedTrue();
    List<KnowledgeBase> findByIsPublishedTrueAndTitleContainingIgnoreCaseOrIsPublishedTrueAndContentContainingIgnoreCase(String title, String content);
    List<KnowledgeBase> findByIsPublishedTrueAndTenant_Id(UUID tenantId);
    List<KnowledgeBase> findByTenant_IdAndIsPublishedTrueAndTitleContainingIgnoreCaseOrTenant_IdAndIsPublishedTrueAndContentContainingIgnoreCase(UUID titleTenant, String title, UUID contentTenant, String content);
    java.util.Optional<KnowledgeBase> findByIdAndTenant_Id(UUID id, UUID tenantId);
}

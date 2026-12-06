package io.snortexware.sisflow.services;

import io.snortexware.sisflow.dto.CreateKnowledgeBaseRequest;
import io.snortexware.sisflow.dto.UpdateKnowledgeBaseRequest;
import io.snortexware.sisflow.entities.Category;
import io.snortexware.sisflow.entities.KnowledgeBase;
import io.snortexware.sisflow.entities.Ticket;
import io.snortexware.sisflow.entities.UserProfile;
import io.snortexware.sisflow.repositories.CategoryRepository;
import io.snortexware.sisflow.repositories.KnowledgeBaseRepository;
import io.snortexware.sisflow.repositories.TicketRepository;
import io.snortexware.sisflow.repositories.UserProfileRepository;
import io.snortexware.sisflow.repositories.TenantRepository;
import io.snortexware.sisflow.security.TenantContext;
import io.snortexware.sisflow.security.exceptions.AppException;
import lombok.RequiredArgsConstructor;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class KnowledgeBaseService {

    private final KnowledgeBaseRepository knowledgeBaseRepository;
    private final UserProfileRepository userProfileRepository;
    private final TicketRepository ticketRepository;
    private final CategoryRepository categoryRepository;
    private final TenantRepository tenantRepository;
    private final TenantContext tenantContext;

    @Cacheable(value = "knowledgeBase", key = "@cacheKeyService.tenantKey('list', #query == null ? '' : #query)")
    public List<KnowledgeBase> list(String query) {
        if (query == null || query.isBlank()) {
            return knowledgeBaseRepository.findByIsPublishedTrueAndTenant_Id(tenantContext.getCurrentTenant());
        }
        return knowledgeBaseRepository
                .findByTenant_IdAndIsPublishedTrueAndTitleContainingIgnoreCaseOrTenant_IdAndIsPublishedTrueAndContentContainingIgnoreCase(tenantContext.getCurrentTenant(), query, tenantContext.getCurrentTenant(), query);
    }

    @Transactional
    @CacheEvict(value = {"knowledgeBase", "ticketKnowledgeBase"}, allEntries = true)
    public KnowledgeBase create(UUID callerId, CreateKnowledgeBaseRequest request) {
        UserProfile author = userProfileRepository.findByIdAndTenant_Id(callerId, tenantContext.getCurrentTenant())
                .orElseThrow(AppException::unauthorized);

        Category category = null;
        if (request.getCategoryId() != null) {
            category = categoryRepository.findById(request.getCategoryId())
                    .orElseThrow(AppException::notFound);
        }

        KnowledgeBase article = KnowledgeBase.builder()
                .tenant(tenantRepository.findById(tenantContext.getCurrentTenant()).orElseThrow(AppException::notFound))
                .title(request.getTitle())
                .content(request.getContent())
                .category(category)
                .author(author)
                .isPublished(Boolean.TRUE.equals(request.getIsPublished()))
                .createdAt(OffsetDateTime.now())
                .updatedAt(OffsetDateTime.now())
                .build();

        return knowledgeBaseRepository.save(article);
    }

    @Transactional
    @CacheEvict(value = {"knowledgeBase", "ticketKnowledgeBase"}, allEntries = true)
    public KnowledgeBase update(UUID id, UpdateKnowledgeBaseRequest request) {
        KnowledgeBase article = knowledgeBaseRepository.findByIdAndTenant_Id(id, tenantContext.getCurrentTenant())
                .orElseThrow(AppException::notFound);

        Category category = null;
        if (request.getCategoryId() != null) {
            category = categoryRepository.findById(request.getCategoryId())
                    .orElseThrow(AppException::notFound);
        }

        article.setTitle(request.getTitle());
        article.setContent(request.getContent());
        article.setCategory(category);
        article.setPublished(Boolean.TRUE.equals(request.getIsPublished()));
        article.setUpdatedAt(OffsetDateTime.now());

        return knowledgeBaseRepository.save(article);
    }

    @Transactional
    @CacheEvict(value = {"knowledgeBase", "ticketKnowledgeBase"}, allEntries = true)
    public void delete(UUID id) {
        KnowledgeBase article = knowledgeBaseRepository.findByIdAndTenant_Id(id, tenantContext.getCurrentTenant()).orElseThrow(AppException::notFound);
        knowledgeBaseRepository.delete(article);
    }

    @Transactional
    @CacheEvict(value = "ticketKnowledgeBase", allEntries = true)
    public void linkToTicket(UUID ticketId, UUID articleId) {
        Ticket ticket = ticketRepository.findByIdAndTenantId(ticketId, tenantContext.getCurrentTenant()).orElseThrow(AppException::notFound);
        KnowledgeBase article = knowledgeBaseRepository.findByIdAndTenant_Id(articleId, tenantContext.getCurrentTenant()).orElseThrow(AppException::notFound);
        ticket.getLinkedArticles().add(article);
        ticketRepository.save(ticket);
    }

    @Transactional
    @CacheEvict(value = "ticketKnowledgeBase", allEntries = true)
    public void unlinkFromTicket(UUID ticketId, UUID articleId) {
        Ticket ticket = ticketRepository.findByIdAndTenantId(ticketId, tenantContext.getCurrentTenant()).orElseThrow(AppException::notFound);
        KnowledgeBase article = knowledgeBaseRepository.findByIdAndTenant_Id(articleId, tenantContext.getCurrentTenant()).orElseThrow(AppException::notFound);
        ticket.getLinkedArticles().remove(article);
        ticketRepository.save(ticket);
    }

    @Cacheable(value = "ticketKnowledgeBase", key = "@cacheKeyService.tenantKey(#ticketId)")
    public List<KnowledgeBase> listForTicket(UUID ticketId) {
        Ticket ticket = ticketRepository.findByIdAndTenantId(ticketId, tenantContext.getCurrentTenant()).orElseThrow(AppException::notFound);

        return new ArrayList<>(ticket.getLinkedArticles());
    }
}

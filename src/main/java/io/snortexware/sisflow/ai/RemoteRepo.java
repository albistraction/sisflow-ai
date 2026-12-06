package io.snortexware.sisflow.ai;

/** A repository as listed by a provider API (or by a runner's `gh`), before it is linked to a project. */
public record RemoteRepo(String fullName, String name, String cloneUrl, String webUrl, String defaultBranch,
                         boolean isPrivate, String description, String slug, java.util.UUID linkedRepositoryId,
                         java.util.UUID linkedProjectId) {
    public RemoteRepo withLink(java.util.UUID repositoryId, java.util.UUID projectId) {
        return new RemoteRepo(fullName, name, cloneUrl, webUrl, defaultBranch, isPrivate, description, slug, repositoryId, projectId);
    }
}

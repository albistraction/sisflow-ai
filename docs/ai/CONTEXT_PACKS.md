# Context packs

Load only the pack that matches the task.

## Identity and tenancy

- `services/auth-service/.../AuthApplicationService.java`
- `services/auth-service/.../AuthController.java`
- `src/main/java/io/snortexware/sisflow/security/`
- `src/main/java/io/snortexware/sisflow/entities/Tenant.java`
- `src/main/java/io/snortexware/sisflow/entities/UserProfile.java`

## Planning and boards

- Controllers: `TicketController`, `WorkItemController`, `BoardController`, `SprintController`, `QueryController`
- Services: `TicketService`, `AuthorizationService`, `NotificationService`
- Repositories: `TicketRepository`, `SprintRepository`, `TicketStatusConfigRepository`
- Frontend: `Board.tsx`, `Backlog.tsx`, `Sprints.tsx`, `TicketDetail.tsx`

## Support and SLA

- Controllers: `SupportController`, `TicketInteractionController`, `SlaController`
- Services: `TicketInteractionService`, `SlaService`, `SlaAutomationService`
- Frontend: `SupportDesk.tsx`, `Slas.tsx`, `TicketDetail.tsx`

## Delivery and SCM

- Controllers: `DeliveryController`, `ScmIntegrationController`, `ScmWebhookController`
- Jenkins: `JenkinsController`, `JenkinsIntegrationService`, `JenkinsRemoteClient`, `JenkinsConnection`
- Security boundary: `SecretCryptoService`, outbound host validation and HMAC callback
- Frontend: `Delivery.tsx`, `Integrations.tsx`

## Time tracking

- `TimesheetController`, `TimeEntryController`, `TimeEntryService`, `TimeEntryRepository`
- Frontend: `Timesheet.tsx`

## Product documentation

- Canonical operator docs: `docs/`
- In-product docs: `frontend/src/pages/app/ProductDocs.tsx`
- Navigation: `frontend/src/components/AppSidebar.tsx`, `frontend/src/App.tsx`

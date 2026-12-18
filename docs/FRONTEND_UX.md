# Frontend and UX guidelines

SisFlow is designed for teams that need the planning depth of Azure DevOps without its navigation overhead. The interface is organized around the user's goal, not around backend services.

## Information architecture

The persistent navigation follows the work lifecycle:

1. **Overview** — what needs attention now.
2. **Plan** — boards, backlogs, sprints, and roadmap.
3. **Execute** — work items, personal queue, and time tracking.
4. **Operate** — support, delivery, and reports.
5. **Organization** — projects, customers, systems, teams, SLAs, and groups.
6. **Settings** — workflow and integration configuration.

The visible context follows `workspace → project → team → sprint`. Board filters refine that context but never change the tenant boundary enforced by the backend.

## Interaction principles

- Keep one primary action per page. Use the blue button for the action that advances the workflow.
- Prefer recognition over recall: keep labels beside navigation icons, show breadcrumbs, and display active filters as removable chips.
- Use progressive disclosure: project, team, and sprint stay visible on the board; less frequent fields live under **More filters**.
- Preserve context. Saved views store useful query combinations and the sidebar remembers its collapsed state.
- Never communicate state with color alone. Pair status colors with names, priority colors with text, and WIP alerts with an icon and message.
- Provide a non-drag alternative for every mutation. Work items open with a click or keyboard so their status can also be edited in the detail view.
- Avoid decorative motion. Transitions are short and disabled when the operating system requests reduced motion.

## Visual system

- The main accent is Azure blue (`#0078d4`), used for selected navigation and primary actions.
- Dense operational screens use compact 36 px controls; navigation and critical actions retain comfortable targets.
- Cards use borders and small shadows instead of glass effects or gradients.
- One hue runs through the palette: neutrals are greys tinted with Azure (hue 206-210), so lines, surfaces and text belong to the accent's family. Tokens live in `frontend/src/index.css`.
- Type is IBM Plex Sans (interface) and IBM Plex Mono (codes such as `SF-142`, branches and tokens), bundled with the app through `@fontsource` packages: no request to a public font CDN, so first render works the same in Docker and private networks.
- Radius follows hierarchy: panels 6 px, controls 4 px, tags 2 px. Labels are sentence case; no uppercase tracked labels or eyebrows that repeat the breadcrumb.
- Motion tokens (`--ease-out`, `--ease-in-out`, `--dur-*`) follow `.claude/skills/ui-craft/references/motion.md`; buttons dip to 97% while pressed and hover styles apply only on devices that can hover.
- Content pages cap their width at 1600 px. Boards intentionally use the full available width.

## Accessibility baseline

- WCAG 2.2 visible focus indicators are defined globally.
- Icon-only actions include accessible names.
- Search is available with `Ctrl/Cmd + K`; navigation collapses with `Ctrl/Cmd + B`.
- Board columns live inside a labeled scrollable region. Work item cards are keyboard-accessible buttons.
- Reduced-motion preferences are honored globally.

## Performance rules

- React Query keeps server state cached and avoids duplicate requests between sidebar, dashboard, and board.
- Board results are capped at 200 cards; large workspaces should use context filters or saved queries.
- Font files are bundled with the app (`@fontsource`), never fetched from public CDNs.
- Visual effects are limited to opacity, color, and small transforms.

## UX references

- [Azure Boards documentation](https://learn.microsoft.com/en-us/azure/devops/boards/)
- [Azure DevOps search and navigation](https://learn.microsoft.com/en-us/azure/devops/project/)
- [Azure Boards Kanban quickstart](https://learn.microsoft.com/en-us/azure/devops/boards/boards/kanban-quickstart)
- [WCAG 2.2](https://www.w3.org/TR/WCAG22/)

## Review checklist

- Can a new user identify the current project and page in under five seconds?
- Is the next recommended action visually clear?
- Does every icon-only button have an accessible name or tooltip?
- Can the flow be completed with a keyboard and without drag-and-drop?
- Are empty, loading, error, and permission states understandable?
- Does the page remain usable at 360 px, 768 px, 1280 px, and 1920 px?
- Is horizontal scrolling limited to intentionally wide boards?

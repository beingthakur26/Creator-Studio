# 01 — Master Product Requirements Document (PRD)

**Product:** Creator Studio  
**Version:** 1.0  
**Date:** 22 December 2026  
**Status:** Proposed product baseline; implementation not authorized  
**Primary users:** The owner managing multiple YouTube channels

---

## 1. Executive Summary

Creator Studio is a focused, multi-channel workspace for planning YouTube content, managing ideas and scripts, scheduling intended publishing dates, and researching competitor channels. It replaces a broad dashboard-style interface with a small number of high-value destinations.

The target experience has two levels:

1. **Global Home:** connected channels and one cross-channel content calendar.
2. **Channel Workspace:** channel identity and blueprint, ideas, channel calendar, competitor tracking, and channel settings.

An individual idea opens a focused workspace for its working title, public YouTube title, description, and script. AI supports title/description/script work and a reviewed Notion export import workflow.

The product is deliberately not a full YouTube Studio replacement, agency platform, task manager, asset DAM, sponsor CRM, or advanced analytics suite.

## 2. Product Principles

1. **Minimal by default:** show only the destinations required for core creator work.
2. **One source of truth:** the same idea and planned date must be reflected consistently across Ideas, Home Calendar and Channel Calendar.
3. **Channel-first organisation:** each idea, script and calendar event belongs to a channel.
4. **Script-first execution:** opening an idea should make its title and script immediately accessible.
5. **AI assists; user decides:** AI may suggest, classify and draft, but must not silently overwrite or discard user content.
6. **Preserve data:** hiding a screen must not automatically delete its data or backend capability.
7. **Clear planning semantics:** an internally planned date is not the same as an actual YouTube scheduled upload.
8. **Progressive disclosure:** advanced or infrequent actions should live in contextual menus, not permanent navigation.

## 3. Goals and Success Criteria

### 3.1 Product goals

- Access any connected channel in no more than two interactions from Home.
- See planned videos for all channels in one calendar.
- Open an idea and immediately understand its title, description and script state.
- Create, edit, paste, save, copy and export scripts reliably.
- Import Notion-exported ideas and scripts with user review and duplicate detection.
- Track competitor channels and turn relevant competitor videos into ideas.
- Use the same simple navigation patterns on desktop and mobile.

### 3.2 Success measures

Measure after implementation and real usage; do not treat these as current metrics.

- Time to open a channel from Home.
- Time to locate an existing idea/script using global search.
- Percentage of script edits saved successfully.
- Notion import completion rate and number of user-corrected mappings.
- Duplicate records prevented during import.
- Percentage of planned calendar events that open the correct idea.
- Mobile navigation task completion rate.
- Number of visible primary navigation destinations (target: one global topbar plus five channel destinations).

## 4. Scope

### 4.1 In scope

- Global floating top navigation.
- Home page with connected channel cards and Global Calendar.
- Channel selector and Add Channel action.
- Channel identity header and Channel Blueprint.
- Channel navigation: Overview, Ideas, Calendar, Competitors, Settings.
- Ideas list/card experience and lightweight status display.
- Individual Idea workspace: working title, main title, description, script editor and contextual AI.
- Competitor list and competitor video detail experience.
- AI-assisted Notion import with preview and explicit approval.
- Global search across channels, ideas, titles and scripts where technically practical.
- Dark/light/system theme and responsive desktop/tablet/mobile layouts.
- Existing public share page preserved unless separately reviewed.

### 4.2 Out of scope for the simplified primary UI

Remove these from the primary navigation/workflow:

- Permanent sidebar.
- Quick Add modal.
- Notification centre and notification settings.
- My Tasks page.
- Resource Library.
- Published Videos page.
- Channel Analytics page.
- Channel Assets page.
- Sponsors page.
- Individual-video Research tab.
- Individual-video Assets tab.
- Individual-video Production tab, including Edit, Publish, Reviews and Metrics as primary sections.

**Data preservation rule:** out of scope for the UI does not mean delete. Existing collections, records, services, integrations and routes must remain untouched until a separate data/deprecation plan is approved.

### 4.3 Deferred / undecided

- Commercial SaaS, billing and multi-tenant architecture.
- Full publishing automation or YouTube scheduling replacement.
- Advanced analytics dashboard.
- Full asset management and binary upload system.
- Notifications and recurring task management.
- Collaboration, roles and team permissions.
- Automatic competitor discovery.

## 5. User Roles and Permissions

### 5.1 Initial user model

The current application is UID-isolated through Firebase Authentication and Firestore rules. The target product is initially a personal multi-channel workspace for its owner.

### 5.2 User permissions

- **Authenticated owner:** manage owned channels, ideas, scripts, calendar dates, competitor records, settings and imports.
- **Public share viewer:** access only a valid, unrevoked, unexpired, limited share snapshot through the existing public share route.
- **AI provider:** receives only the task payload and channel context required for a requested generation, subject to the server-side AI request contract. It does not receive unrestricted database access.
- **Import classifier:** may analyse uploaded export content in the import workflow; it cannot commit changes until the user approves the import plan.

Do not assume a future team role model. The single-owner versus multi-user policy must be explicitly decided before changing allowlists or Firestore rules.

## 6. Information Architecture and Route Requirements

| Destination | Target route | Status |
|---|---|---|
| Home | `/` | Existing route; target becomes simplified Home |
| Channel Overview | `/channel/:id/overview` | Existing |
| Channel Ideas | `/channel/:id/ideas` | Existing |
| Individual Idea | `/channel/:id/ideas/:videoId` | Existing |
| Channel Calendar | `/channel/:id/calendar` | Existing |
| Competitors | `/channel/:id/competitors` | Existing |
| Competitor Detail | `/channel/:id/competitors/:competitorId` | Proposed; verify router |
| Channel Settings | `/channel/:id/settings` | Existing |
| Global Settings | `/settings` | Existing |
| Notion Import | existing `/channel/:id/import` or contextual Overview action | Existing route; launch method to be decided |
| Public Share | `/share/:shareId` | Existing; preserve |

Route guards, legacy redirects and unknown-route behaviour must continue to work. Do not introduce a new route without checking `App.tsx` and `ChannelPage.tsx` first.

## 7. Global Application Shell

### 7.1 Floating topbar

Contents, in order:

1. Creator Studio logo/name — click returns to Home.
2. Global Search.
3. Channels dropdown.
4. Global Settings.
5. Theme switcher.
6. Profile/account menu with logout.

Requirements:

- Centered, constrained width on desktop; not edge-to-edge.
- Floating rounded surface with restrained glassmorphism.
- Remains available during page navigation and preferably while scrolling.
- No permanent sidebar.
- Do not duplicate profile, settings or sign-out controls elsewhere.
- Hover and click both work for desktop dropdown access.
- Click/tap works on touch devices; never require hover on mobile.
- Dropdown closes on Escape and outside click.
- Focus order and keyboard operation are supported.

### 7.2 Channels dropdown

Must show each owned/connected channel with avatar, name and optional handle/niche descriptor. Each item opens its Channel Overview. Include Add Channel in the same dropdown. Do not show unnecessary channel metrics here.

### 7.3 Global search

Search categories:

- Channels.
- Working titles.
- Main YouTube titles.
- Script content, if indexing/query design can support it efficiently and safely.

Results must be grouped by type and route to the correct destination. A keyboard shortcut such as Ctrl/Cmd+K is recommended. Search must respect current user ownership and never reveal another user's data.

### 7.4 Profile menu

Show account details and Sign Out. Profile/account information appears in one place only.

## 8. Home Requirements

### 8.1 Connected Channels section

- Appears first.
- Heading: “Your Channels” or equivalent.
- Shows total number of connected channels.
- Uses compact clickable cards.
- Four cards per row at suitable desktop widths; two on tablet; one on narrow mobile (two only where readable).
- Card displays avatar, channel name, handle or short niche descriptor, and subtle channel identity colour.
- Clicking a card opens `/channel/:id/overview`.
- Avoid repeating detailed subscriber/view statistics on Home.
- Add Channel remains in Channels dropdown; a second Home add button is optional only if usability testing demonstrates value.

### 8.2 Global Calendar section

- Appears below Connected Channels.
- Not a separate primary navigation destination.
- Supports month and week views; mobile may use agenda/list presentation.
- Displays planned ideas across all channels.
- Uses each channel's identity colour plus visible channel name/text; colour is never the only identifier.
- Supports channel filtering.
- Clicking an event opens a compact detail panel with title, channel, date, status and Open Idea action.
- Open Idea navigates to the correct individual idea.
- Events represent planned content unless actual YouTube schedule state is independently verified.
- Rescheduling updates the canonical idea/video publish date and must be reflected in all calendar surfaces.
- Distinguish Planned, Ready, Scheduled and Published states without conflating internal planning with YouTube scheduling.

## 9. Channel Workspace Requirements

### 9.1 Channel identity header

Display:

- Banner.
- Profile picture.
- Channel name and handle.
- Description.
- Contact/business email when available.
- YouTube link.
- Sync action.
- Edit Details action.
- Import from Notion action.

No duplicate metric cards should be embedded in the header and repeated below. Keep actions compact and secondary to identity.

### 9.2 Floating channel navigation

Five destinations:

1. Overview.
2. Ideas.
3. Calendar.
4. Competitors.
5. Settings.

Use a horizontally arranged floating surface. Keep Overview accessible even when on other channel pages. Use clear selected state. Mobile navigation may scroll horizontally.

## 10. Channel Overview Requirements

Content order:

1. Channel identity header.
2. Floating channel navigation.
3. Four channel metrics.
4. Channel Blueprint.
5. Channel Calendar preview.

### 10.1 Metrics

Show once only:

- Subscribers.
- Total Views.
- Total Videos.
- Last Upload.

Remove Next Planned and Last Sign In from this page. Avoid duplicate subscriber/view counters in the header and metric strip. Use honest unavailable states for missing information.

### 10.2 Channel Blueprint

Fields:

- Niche.
- Category.
- Target Audience.
- Content Pillars.
- Primary Language.
- Target Region(s).
- Videos Per Week.
- Preferred Publishing Days.
- Primary Keywords.

Use a compact, readable information layout rather than a large set of dashboard cards. Edit through a clear edit interaction or Channel Settings. The same structured information should be available as context to AI tasks.

### 10.3 Channel Calendar preview

Show a compact preview of only the selected channel's planned ideas. Full month/week interaction remains on the Channel Calendar page. Do not also show the old Upcoming Publishing section as a separate duplicate calendar.

### 10.4 Remove from Overview UI

- Content Pipeline dashboard.
- Recent Work.
- Published Videos section.
- Quick Action collection.
- Next Planned metric.
- Last Sign In metric.
- Duplicate metrics.

## 11. Ideas Page Requirements

### 11.1 Page header and controls

- Title: Ideas.
- New Idea action.
- Search.
- Filters.
- Sorting.
- Default clean card/list display.
- Existing board/Kanban view may remain as a secondary view if it remains useful and stable; it must not dominate the experience.

### 11.2 Idea card content

- Working title.
- Main YouTube title when available.
- Short description when available.
- Simple visible status.
- Planned publishing date.
- Optional content pillar/format.

Do not display every stored field on each card.

### 11.3 Search/filter/sort

Recommended filters:

- Status.
- Planned date.
- Content pillar.
- Format.

Recommended sort:

- Recently updated.
- Planned publish date.
- Creation date.

### 11.4 Simple status presentation

Suggested visible labels:

- Idea.
- In Progress.
- Ready.
- Planned.
- Published.

These are presentation labels only until a mapping is approved. Existing Firestore 11-stage pipeline values must not be changed casually. Map the simplified labels to existing stages in a documented, reversible way.

### 11.5 Idea actions

- Open.
- Edit basic fields.
- Change status.
- Change planned date.
- Archive (new capability if not already present; archive must be reversible).

## 12. Individual Idea Workspace Requirements

The primary purpose is title and script work.

### 12.1 Screen structure

1. Back to Ideas.
2. Working Title.
3. Main YouTube Title.
4. Description.
5. Script Editor.
6. Small contextual actions.

### 12.2 Working Title

Internal title used in cards, search and calendar fallback. It is distinct from the public-facing title.

### 12.3 Main YouTube Title

- Manual entry.
- AI-generated alternatives.
- User selection/approval.
- Manual editing.
- AI must not silently overwrite a selected title.

### 12.4 Description

- Optional editable field.
- Manual entry.
- AI generation/improvement.
- Preserve user text and versions where currently supported.

### 12.5 Script editor

- Primary visual focus of the page.
- Supports paste and direct writing.
- Retains readable formatting for long scripts.
- Autosaves and exposes truthful save status.
- Preserves script version history.
- Supports copy and Markdown export.
- Has a discoverable Edit affordance.
- Three-dot menu contains secondary actions: Generate, Improve, Rewrite, Version History, Copy, Export.
- AI output is previewed or applied only through a user-controlled action.

### 12.6 Remove from primary screen

- Separate Overview tab.
- Research tab.
- Assets tab.
- Production tab and Edit/Publish/Reviews/Metrics sub-views.

Hiding these surfaces must not automatically delete their historical data or supporting code.

## 13. Calendar Requirements

### 13.1 Global Calendar

- All channels.
- Month/week views.
- Channel filter.
- Colour-coded events with explicit channel identity.
- Event details and open-idea navigation.

### 13.2 Channel Calendar

- Only current channel's ideas.
- Month/week views.
- Mobile-friendly agenda fallback.
- Event click opens its idea.
- Rescheduling updates the same canonical date field.

### 13.3 Scheduling terminology

Use distinct concepts for:

- **Planned date:** an internal target chosen by the creator.
- **YouTube scheduled date:** a verified scheduling state on YouTube, if the integration supports and confirms it.
- **Published date:** an actual published timestamp.

Never infer one from another.

## 14. Competitors Requirements

### 14.1 Competitor list

Use horizontal list rows instead of a dense grid.

Each row may contain:

- Channel avatar.
- Name and handle.
- Subscriber count if available.
- Median/average view metric with its definition.
- Tracked video count.
- Last refresh time.
- Open Details action.

Provide Add Competitor and Refresh actions.

### 14.2 Competitor detail

Proposed route: `/channel/:id/competitors/:competitorId`.

Header:

- Channel avatar/banner where available.
- Name and handle.
- Subscriber count and available public metrics.
- Open YouTube.
- Refresh data.

Video list:

- Thumbnail.
- Title.
- Views.
- Publish date.
- Views per day if available.
- Outlier/trending label.
- Open on YouTube.
- Add to My Ideas.

AI explanation is a contextual action (“Why is this performing well?”), not a permanent large dashboard panel.

Preserve existing competitor scoring logic until separately reviewed.

## 15. Channel Settings Requirements

Sections:

### Identity
- Channel name.
- Handle.
- Description.
- Banner/profile references.
- YouTube URL.
- Channel colour.

### Blueprint
- Niche/category.
- Audience.
- Pillars.
- Language/region.
- Publishing target/days.
- Keywords.

### Connections
- YouTube connection state.
- Available sync/refresh information.

### Data and management
- Existing channel configuration.
- Notion import access.
- Delete channel with explicit destructive confirmation.

Avoid duplicating the same editable fields across Overview and Settings. Overview should present the information; Settings should own structured editing where practical.

## 16. Notion Import and AI Cleanup Requirements

### 16.1 Entry point

Channel Overview → Import from Notion. Existing `/channel/:id/import` route may be retained behind this contextual entry point.

### 16.2 Inputs

Preserve current supported Notion ZIP/CSV/Markdown parsing. Validate archive and file sizes, supported formats and malformed inputs.

### 16.3 AI classification

AI may identify and map:

- Working title.
- Main title.
- Description.
- Full script.
- Content pillar.
- Video format.
- Keywords.
- Planned date.
- Channel association.

AI may flag:

- Potentially irrelevant archive notes.
- Empty/unmapped properties.
- Duplicate records.
- Ambiguous relations.
- Incomplete records.

AI must not permanently delete or silently exclude original user content. Preserve source references and report excluded/uncertain items.

### 16.4 Review screen

Show:

- Recommended records.
- Uncertain records.
- Potential duplicates.
- Unsupported/unmapped fields.
- Excluded items with reason.
- Destination mapping.

Allow user selection and mapping edits. Require explicit approval before writes.

### 16.5 Import commit

- Reuse existing idempotency and batch tracking where possible.
- Avoid duplicates on retry.
- Preserve parent/child relationship integrity.
- Provide clear success/failure/partial-success summary.
- Preserve undo support.
- Do not modify the source ZIP/export.

## 17. Global Settings Requirements

Keep the existing `/settings` page but remove duplicated account controls from elsewhere.

Retain only the settings that remain relevant to the simplified product:

- Profile/account and sign-out entry point, coordinated with topbar.
- Theme preference.
- AI model preference and connection test.
- YouTube connection/quota information if still used by retained features.
- Backup/export/import and data management, subject to existing safety behaviour.
- Application version/about information.

Notification controls, task settings and unused features should not occupy the simplified settings interface. Do not delete the underlying secrets or APIs without a separate decision.

## 18. Public Sharing

Preserve `/share/:shareId` unless separately reviewed.

- Public read-only view only.
- Only explicitly selected fields in the share snapshot.
- Expiry and revocation checks remain enforced.
- No public listing of share records.
- Do not expose scripts or notes unless the share record explicitly includes them.

## 19. Non-Functional Requirements

### Reliability
- No silent data loss.
- Truthful save state.
- Clear import failure handling.
- Route-level error recovery.
- Preserve authentication and ownership checks.

### Performance
- Keep route-level code splitting.
- Avoid loading hidden/deferred modules in Home by default when safe.
- Avoid expensive full-script search on every keystroke; use debounce/indexing strategy.
- Keep calendar responsive with many records.

### Accessibility
- Keyboard-operable navigation and menus.
- Visible focus indicators.
- Escape closes popovers.
- Hover is never the only trigger.
- Sufficient colour contrast.
- Status never indicated by colour alone.
- Accessible labels for icon-only controls.

### Responsive design
- Desktop: centered floating topbar, four channel cards per row, full calendar.
- Tablet: compact topbar, two channel cards per row, adaptive calendar.
- Mobile: compact header, tap-based selector, agenda/compact calendar, horizontal channel navigation and full-width editor.

## 20. Dependencies and Open Decisions

1. Confirm whether Global Search must search full script bodies or only titles/metadata in the first release.
2. Decide the exact simple status mapping to existing 11 stages.
3. Confirm how the planned date differs from any existing `publishAt`/YouTube schedule semantics.
4. Decide whether competitor detail is a new route or an in-page drawer.
5. Decide whether current profile/connection settings remain in one global settings page or a compact account menu.
6. Define the owner-only versus multi-user access policy before any security-rule change.
7. Finalize font choice: Onest is the current preferred main UI font; DM Mono is selected for metadata/technical text.
8. Confirm the Teal + Graphite token values during visual prototyping.

## 21. Release Acceptance Checklist

- [ ] Global topbar replaces sidebar in the simplified interface.
- [ ] Channels dropdown lists channels and Add Channel.
- [ ] Search, settings, theme and profile work without duplication.
- [ ] Home shows compact channels first and Global Calendar below.
- [ ] Four channel cards fit at suitable desktop width.
- [ ] Planned events identify their channel and open the correct idea.
- [ ] Channel header and floating channel navigation work.
- [ ] Overview shows four metrics once, Channel Blueprint and calendar preview.
- [ ] Ideas page supports search/filter/sort and opening ideas.
- [ ] Individual Idea screen prioritizes title, description and script.
- [ ] Script autosave, history, copy and export work.
- [ ] Competitor list and detail/video browsing work.
- [ ] Notion AI import requires user review and approval.
- [ ] Existing data remains intact.
- [ ] Public share access remains safe.
- [ ] Dark/light themes and responsive layouts are verified.
- [ ] Existing 11-stage data semantics are preserved or formally migrated.

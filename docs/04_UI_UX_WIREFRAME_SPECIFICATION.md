# 04 — UI/UX Wireframe Specification

**Product:** Creator Studio  
**Version:** 1.0  
**Date:** 22 December 2026  
**Status:** Design specification; not a final pixel-perfect visual design or implementation authorization  
**Visual identity:** Teal + Graphite  
**Typography:** Onest + DM Mono  
**Style:** Minimal, selective glassmorphism, content-first

---

## 1. Design Direction

Creator Studio should feel like a focused creative workspace rather than a traditional administrative dashboard.

### Visual principles

- Graphite neutral foundation with Teal as the primary interaction accent.
- Floating, centered top navigation instead of a permanent sidebar.
- Compact channel cards and readable content lists.
- Strong hierarchy and generous but efficient spacing.
- Selective glass surfaces for floating navigation and popovers only.
- Solid, high-contrast surfaces for script editing and dense content.
- Channel-specific identity colours for calendar events.
- Minimal animation and subtle interaction feedback.

### Typography

- **Onest:** headings, navigation, buttons, body text, form labels, cards and scripts.
- **DM Mono:** numbers, dates, timestamps, IDs, shortcuts, word counts and technical metadata.

DM Mono must not be used as the default typeface for long-form script text.

## 2. Global Layout Grid

### 2.1 Desktop page frame

```text
┌─────────────────────────────────────────────────────────────────────┐
│                         Floating Topbar                              │
│  Brand       Search       Channels        Settings  Theme  Profile   │
└─────────────────────────────────────────────────────────────────────┘

               ┌───────────────────────────────────────┐
               │                                       │
               │          Main Content Container       │
               │                                       │
               │    Home / Channel / Idea / Settings   │
               │                                       │
               └───────────────────────────────────────┘
```

Recommended starting values:

- Main content max width: approximately 1200–1440px, adjusted per screen.
- Topbar max width: approximately 1120–1240px.
- Topbar height: approximately 64–72px.
- Main content horizontal padding: 24–32px on desktop.
- Vertical section spacing: 28–40px.
- No fixed sidebar column.

Use a fluid container with `max-width`; do not hardcode a single desktop width.

### 2.2 Tablet

- Topbar becomes more compact.
- Search may collapse to an icon that expands into an input.
- Channel cards use two columns.
- Channel navigation remains horizontal or becomes scrollable.
- Calendar adapts to available space.

### 2.3 Mobile

- Compact topbar with logo, channel selector, search and profile/menu.
- Settings and theme may be placed in a compact profile/menu panel if necessary.
- Do not depend on hover.
- Channel cards use one column on narrow screens; two columns only when readable.
- Calendar may switch to agenda or list mode.
- Channel navigation is horizontally scrollable.
- Idea editor uses a single-column layout.
- Floating elements must not cover the main script or essential controls.

## 3. Design Tokens

The following values are proposed starting tokens. They should be tuned through a high-fidelity prototype and contrast checks. They are not yet verified against the current CSS token file.

### 3.1 Brand tokens

| Token | Value | Use |
|---|---|---|
| `--cs-brand-primary` | `#0D9DA4` | Primary actions and selected accents |
| `--cs-brand-hover` | `#0B858B` | Hover state |
| `--cs-brand-soft` | `#DDF4F2` | Light theme accent surface |
| `--cs-brand-muted` | `#B8E3E0` | Soft accent |
| `--cs-graphite-950` | `#111619` | Dark page background |
| `--cs-graphite-900` | `#191F23` | Main dark surface |
| `--cs-graphite-800` | `#222B30` | Elevated surface |
| `--cs-graphite-700` | `#303B40` | Hover/elevated surface |
| `--cs-border-dark` | `#364146` | Dark theme borders |
| `--cs-text-dark` | `#F4F8F7` | Main dark text |
| `--cs-text-muted-dark` | `#A5B2B2` | Secondary dark text |
| `--cs-light-bg` | `#F4F8F7` | Light page background |
| `--cs-light-surface` | `#FFFFFF` | Light cards/panels |
| `--cs-light-border` | `#DCE6E4` | Light borders |
| `--cs-light-text` | `#192427` | Light main text |
| `--cs-light-muted` | `#687777` | Light secondary text |

### 3.2 Semantic tokens

Components must consume semantic tokens rather than raw colour literals:

- `--cs-bg`
- `--cs-surface`
- `--cs-surface-elevated`
- `--cs-surface-hover`
- `--cs-border`
- `--cs-text-primary`
- `--cs-text-secondary`
- `--cs-text-tertiary`
- `--cs-accent`
- `--cs-accent-hover`
- `--cs-accent-soft`
- `--cs-success`
- `--cs-warning`
- `--cs-danger`
- `--cs-info`
- `--cs-focus-ring`

### 3.3 Status palette

Use distinct functional colours:

- Success: green.
- Warning: amber.
- Error/destructive: red.
- Information: blue or teal.

Do not use Teal for every semantic status.

### 3.4 Channel identity tokens

Each channel has an independent configurable colour, for example:

- `--channel-color-1`
- `--channel-color-2`
- `--channel-color-3`

The actual colour must come from the channel record/settings. Use it for calendar event accents and small channel identifiers, not as the entire application theme.

## 4. Typography Tokens

Proposed typography scale:

| Token | Suggested size | Font | Usage |
|---|---:|---|---|
| Display | 32–40px | Onest | Rare page hero/title |
| H1 | 28–32px | Onest | Main page title |
| H2 | 22–24px | Onest | Section title |
| H3 | 18–20px | Onest | Card/panel title |
| Body | 14–16px | Onest | Main content |
| Small | 12–13px | Onest | Secondary details |
| Micro | 11–12px | Onest | Compact metadata only |
| Mono | 11–14px | DM Mono | Dates, counts, IDs, time, keyboard hints |

Use comfortable line height for scripts, approximately 1.55–1.75 depending on font size. Avoid condensed typefaces for script content.

## 5. Spacing, Radius, Borders and Shadows

### 5.1 Spacing scale

Base spacing unit: 4px.

| Token | Value |
|---|---:|
| `space-1` | 4px |
| `space-2` | 8px |
| `space-3` | 12px |
| `space-4` | 16px |
| `space-5` | 20px |
| `space-6` | 24px |
| `space-8` | 32px |
| `space-10` | 40px |
| `space-12` | 48px |

### 5.2 Radius

- Small controls: 8px.
- Standard cards/inputs: 12px.
- Large panels: 16px.
- Floating navigation/popovers: 18–24px.
- Pill controls: fully rounded where appropriate.

### 5.3 Borders and shadows

- Use one-pixel low-contrast borders for cards and controls.
- Use soft shadows for floating surfaces only.
- Avoid strong shadows on every card.
- Focus rings must be visible in both themes.

### 5.4 Glass surfaces

Apply glass only to:

- Global topbar.
- Channels dropdown.
- Floating channel navigation.
- Search popover.
- Compact floating menus.

Starting values:

- Background opacity: approximately 70–85%, tuned to backdrop.
- Backdrop blur: approximately 16–24px.
- Thin translucent border.
- Subtle shadow.

Avoid glass effects on script editor, dense lists and surfaces where readability is more important than decoration. Provide a solid-surface fallback for browsers without backdrop-filter support.

## 6. Screen Wireframe — Global Topbar

```text
┌──────────────────────────────────────────────────────────────────┐
│ [C] Creator Studio   [ Search channels, ideas, scripts... ]        │
│                         [ Channels ▾ ] [Settings] [Theme] [Avatar] │
└──────────────────────────────────────────────────────────────────┘
```

### Components

- `AppLogoLink`
- `GlobalSearchTrigger` / `GlobalSearchPopover`
- `ChannelsDropdownTrigger`
- `ChannelsDropdownPanel`
- `ChannelDropdownItem`
- `AddChannelAction`
- `GlobalSettingsButton`
- `ThemeSwitcher`
- `ProfileMenu`

### Interactions

- Logo click → Home.
- Search click/shortcut → search popover.
- Channel hover/click → dropdown.
- Channel item click → channel Overview.
- Add Channel → existing Add Channel flow.
- Settings click → `/settings`.
- Theme control cycles/selects System/Light/Dark.
- Avatar click → profile/account menu.
- Escape/outside click closes transient surfaces.

Do not display the old sidebar, Quick Add or notification bell.

## 7. Screen Wireframe — Channels Dropdown

```text
                   ┌─────────────────────────────┐
                   │ Your Channels        04     │
                   ├─────────────────────────────┤
                   │ [Avatar] Channel One       ›│
                   │ [Avatar] Channel Two       ›│
                   │ [Avatar] Channel Three     ›│
                   │ [Avatar] Channel Four      ›│
                   ├─────────────────────────────┤
                   │ + Add New Channel           │
                   └─────────────────────────────┘
```

Requirements:

- Compact width, enough space for readable names.
- Channel avatar and subtle identity colour.
- Hover/selected row treatment.
- Dropdown must not cover or clip critical controls.
- Keyboard navigation and focus management.
- Touch equivalent on mobile.

## 8. Screen Wireframe — Home

```text
┌──────────────────────────────────────────────────────────────────┐
│ TOPBAR                                                           │
└──────────────────────────────────────────────────────────────────┘

Your Channels                                            04 Channels
┌────────────────────┐ ┌────────────────────┐
│ [Avatar] Channel 1 │ │ [Avatar] Channel 2 │
│ niche / handle     │ │ niche / handle     │
└────────────────────┘ └────────────────────┘
┌────────────────────┐ ┌────────────────────┐
│ [Avatar] Channel 3 │ │ [Avatar] Channel 4 │
│ niche / handle     │ │ niche / handle     │
└────────────────────┘ └────────────────────┘

Global Calendar                         [Month] [Week] [Filter]
┌──────────────────────────────────────────────────────────────────┐
│                 Calendar grid / week layout                      │
│       [orange: idea] [teal: idea] [purple: idea]                  │
└──────────────────────────────────────────────────────────────────┘
```

### Home components

- `HomePage`
- `PageContainer`
- `SectionHeader`
- `ChannelCardGrid`
- `ChannelCard`
- `GlobalCalendarSection`
- `CalendarToolbar`
- `CalendarGrid` / `CalendarWeekView`
- `CalendarEvent`
- `CalendarEventPopover`
- `ChannelFilter`

### Channel card

Content:

- Avatar.
- Channel name.
- Handle or niche subtitle.
- Small channel colour indicator.

Behaviour:

- Whole card is clickable.
- Hover elevation is subtle.
- Clear focus state.
- No duplicated channel statistics.

### Calendar event

Content:

- Channel colour indicator.
- Channel name.
- Shortened title with full title available on focus/click.
- Planned/status indicator.

Do not rely on colour alone.

## 9. Screen Wireframe — Channel Workspace Header

```text
┌──────────────────────────────────────────────────────────────────┐
│                         CHANNEL BANNER                            │
│                                                                  │
└──────────────────────────────────────────────────────────────────┘
  [Avatar]  Channel Name                                             
            @handle                                                   
            Channel description                                     
            [YouTube] [Sync] [Edit Details] [Import Notion]          

       ┌────────────────────────────────────────────────────┐
       │ Overview  Ideas  Calendar  Competitors  Settings    │
       └────────────────────────────────────────────────────┘

       [Subscribers] [Total Views] [Total Videos] [Last Upload]
```

### Components

- `ChannelIdentityHeader`
- `ChannelBanner`
- `ChannelAvatar`
- `ChannelIdentityText`
- `ChannelHeaderActions`
- `ChannelFloatingNavigation`
- `ChannelNavItem`
- `ChannelMetricStrip`

### Behaviour

- Banner may have a defined maximum height and responsive crop.
- Avatar overlaps banner edge only if it remains responsive and does not obscure content.
- Header actions are compact.
- Navigation appears directly below the identity section.
- On mobile, actions may move into an overflow menu.

## 10. Screen Wireframe — Channel Overview

```text
[CHANNEL HEADER]
[CHANNEL NAVIGATION]

┌──────────────┐ ┌──────────────┐ ┌──────────────┐ ┌──────────────┐
│ Subscribers  │ │ Total Views  │ │ Total Videos │ │ Last Upload  │
└──────────────┘ └──────────────┘ └──────────────┘ └──────────────┘

Channel Blueprint                                      [Edit]
┌──────────────────────────────────────────────────────────────────┐
│ Niche              Category             Target Audience           │
│ Content Pillars    Language             Target Regions             │
│ Videos / Week      Publishing Days      Primary Keywords           │
└──────────────────────────────────────────────────────────────────┘

Channel Calendar Preview                              [Open Calendar]
┌──────────────────────────────────────────────────────────────────┐
│ Date               Planned idea                    Status         │
│ 28 Dec             Video title                     Planned        │
│ 04 Jan             Video title                     In Progress    │
└──────────────────────────────────────────────────────────────────┘
```

### Requirements

- Four metrics only, displayed once.
- Blueprint uses compact labelled rows or a restrained responsive grid.
- Calendar preview contains only current channel ideas.
- No Content Pipeline dashboard, Recent Work, Published Videos or Quick Actions sections.

## 11. Screen Wireframe — Ideas

```text
[CHANNEL HEADER]
[CHANNEL NAVIGATION]

Ideas                                                     [+ New Idea]
[Search ideas...] [Status ▾] [Pillar ▾] [Sort ▾] [Card/List]

┌──────────────────────────────┐ ┌──────────────────────────────┐
│ Idea / In Progress           │ │ Idea / Planned               │
│ Working title                │ │ Working title                │
│ Main title (if available)    │ │ Main title                   │
│ Short description            │ │ Short description            │
│ Date / Status                │ │ Date / Status                │
└──────────────────────────────┘ └──────────────────────────────┘
```

### Components

- `IdeasPage`
- `IdeasHeader`
- `NewIdeaButton`
- `IdeaSearchInput`
- `IdeaFilterMenu`
- `IdeaSortMenu`
- `IdeaViewSwitcher` (optional secondary board/list view)
- `IdeaCard`
- `IdeaStatusBadge`
- `IdeaDateLabel`
- `IdeasEmptyState`

### Idea card interaction

- Click card → open individual idea.
- Secondary menu → edit basic fields, change status/date, archive.
- Avoid large action button groups on every card.
- Archive must be reversible and must not be confused with deletion.

## 12. Screen Wireframe — Individual Idea Workspace

```text
[‹ Back to Ideas]                                  [Status]

Working Title
[Why Some Characters Never Explain Themselves                 ]

Main YouTube Title
[The Psychology of Characters Who Never Explain Themselves   ] [AI]

Description
[Write or generate the video description...                   ] [AI]

Script                                                     [•••]
┌──────────────────────────────────────────────────────────────────┐
│                                                                  │
│  Script content                                                  │
│                                                                  │
│  Long-form readable editor/preview                               │
│                                                                  │
│                                                                  │
└──────────────────────────────────────────────────────────────────┘
Saved · 1,250 words · 8 min estimated reading time
```

### Components

- `IdeaWorkspacePage`
- `BackToIdeasLink`
- `IdeaStatusControl`
- `WorkingTitleField`
- `MainTitleField`
- `DescriptionField`
- `AIInlineAction`
- `ScriptSection`
- `ScriptEditor`
- `ScriptPreview`
- `ScriptSaveStatus`
- `ScriptMetadata`
- `ScriptOverflowMenu`
- `ScriptVersionHistoryPanel`

### Three-dot menu

- Edit (secondary entry; direct editor affordance must also exist).
- Generate with AI.
- Improve with AI.
- Rewrite.
- Version History.
- Copy Script.
- Export Markdown.

### Editor states

- View/preview.
- Editing.
- Saving.
- Saved.
- Save failed.
- No script yet.
- AI generation in progress.
- AI result awaiting user review.

Never discard editor content on transient failure. Before navigating away with unsaved edits, keep the existing leave-guard behaviour or an equivalent reliable mechanism.

## 13. Screen Wireframe — Competitors

```text
[CHANNEL HEADER]
[CHANNEL NAVIGATION]

Competitors                                          [+ Add Competitor]
[Search competitors...] [Sort] [Refresh]

┌──────────────────────────────────────────────────────────────────┐
│ [Avatar] Competitor Channel Name                         [Open ›] │
│          @handle · subscribers · median views                     │
│          tracked videos · last refreshed                           │
└──────────────────────────────────────────────────────────────────┘
```

### Competitor detail proposal

```text
[‹ Competitors]
[Banner / Avatar] Competitor Name           [YouTube] [Refresh]

Recent Videos
┌──────────────────────────────────────────────────────────────────┐
│ [Thumbnail] Video title                                           │
│             views · published · views/day · Outlier               │
│             [Open YouTube] [Add to My Ideas]                       │
└──────────────────────────────────────────────────────────────────┘
```

A separate detail route is proposed, but a page drawer is an alternative. Choose one after inspecting existing routing and usability. Do not build both.

## 14. Screen Wireframe — Channel Settings

```text
[CHANNEL HEADER]
[CHANNEL NAVIGATION]

Channel Settings

Channel Identity
[Name] [Handle] [Description] [YouTube URL]
[Avatar/Banner references] [Channel Colour]

Channel Blueprint
[Niche] [Category] [Audience]
[Pillars] [Language] [Regions]
[Videos per week] [Publishing days] [Keywords]

Connections
[YouTube state] [Refresh]

Data & Management
[Import from Notion] [Delete Channel]
```

Use sections or simple tabs only if the form becomes too long. Keep settings understandable and avoid duplicating the Overview information display unnecessarily.

## 15. Screen Wireframe — Notion Import

```text
Import from Notion

[Drop ZIP / CSV / Markdown export here] [Browse]

Step 1: Files extracted and parsed
Step 2: Databases and properties detected
Step 3: AI classification and mapping

Import Review
┌──────────────────────────────────────────────────────────────────┐
│ Recommended                                                       │
│ [x] Idea title                                                    │
│ [x] Script                                                        │
│ [x] Planned date                                                  │
│                                                                  │
│ Needs review                                                     │
│ [ ] Ambiguous relation                                            │
│ [ ] Unmapped property                                             │
│                                                                  │
│ Duplicate candidates                                              │
│ [Review pair]                                                     │
│                                                                  │
│ Excluded / irrelevant (reason shown; original preserved)          │
└──────────────────────────────────────────────────────────────────┘

[Cancel] [Save Review] [Approve and Import]
```

### Components

- `NotionImportLauncher`
- `NotionFileDropzone`
- `ImportProgress`
- `DetectedDatabaseList`
- `AIClassificationSummary`
- `ImportRecordTable`
- `FieldMappingEditor`
- `DuplicateReviewPanel`
- `ExcludedRecordDisclosure`
- `ImportCommitConfirmation`
- `ImportResultSummary`
- `UndoImportAction`

The commit button must be disabled until validation is complete and a user explicitly selects approval. AI analysis alone must never write to Firestore.

## 16. Global Settings Screen

Keep the existing Settings page as a compact page. Remove notification controls from the visible target settings.

Suggested groups:

- Account/profile and access status.
- Appearance (System/Light/Dark).
- AI model preference and connection test.
- YouTube connection/quota if still needed by retained functionality.
- Backup/export/import and data management.
- Application version/about.

Profile avatar remains the single obvious place for account menu and sign-out. Settings may show account details but should not create duplicate logout controls without a clear need.

## 17. Component Library and State Standards

Use the existing shared UI primitives wherever practical. Prefer token-driven reusable components.

### Core components

- Button variants: primary, secondary, ghost, destructive.
- Text input, textarea, select, date picker.
- Card/surface.
- Badge/status label.
- Dropdown/popover.
- Dialog/modal.
- Tabs/navigation item.
- Table/list row.
- Skeleton/loading state.
- Tooltip.
- Toast/inline error.
- Empty state.

### Interaction states

Every interactive component should define:

- Default.
- Hover.
- Focus-visible.
- Active/pressed.
- Disabled.
- Loading.
- Error where applicable.

### Surface hierarchy

- Page background.
- Base surface.
- Elevated surface.
- Floating glass surface.
- Modal overlay.

Do not use multiple surface treatments without a clear hierarchy.

## 18. Motion and Interaction

Recommended motion:

- Dropdown open/close: fade + short vertical movement.
- Popover: fade/scale subtly.
- Card hover: very slight elevation or border tint.
- Navigation selected state: short background transition.
- Loading: restrained progress/skeleton indicators.

Avoid:

- Large bouncy transitions.
- Persistent glowing elements.
- Long animation durations.
- Motion that blocks interaction.

Respect `prefers-reduced-motion`.

## 19. Empty, Loading and Error States

### Home

- No channels: clear Add Channel action.
- No planned ideas: friendly empty calendar with route to Ideas.
- Calendar loading/error: show skeleton or retry message without hiding channels.

### Ideas

- No ideas: New Idea action.
- No filter results: clear filters.
- Loading: card skeletons.

### Individual Idea

- No script: empty editor with paste/write/generate choices.
- Saving: visible status.
- Save failed: preserve text, show retry.
- AI failure: retain existing script/title.

### Competitors

- No competitors: Add Competitor.
- No tracked videos: explain that a refresh or additional data may be required.
- API error: show last available data with stale indicator where appropriate.

### Notion Import

- Unsupported file: explain accepted formats.
- Parsing error: preserve selected files and show actionable reason.
- AI unavailable: offer deterministic/manual import path.
- Partial import: clearly list created, skipped and failed items.

## 20. Accessibility

- All controls keyboard accessible.
- Visible focus ring using semantic focus token.
- Dropdowns and dialogs manage focus correctly.
- Escape closes transient surfaces.
- Hover is never the only method of access.
- Meaningful accessible names for icon-only buttons.
- Text and interactive states meet WCAG contrast expectations.
- Calendar event channel identification is not colour-only.
- Script editor supports keyboard selection, paste and text navigation.
- Reduced motion preference respected.

## 21. Responsive Behaviour Matrix

| Component | Desktop | Tablet | Mobile |
|---|---|---|---|
| Topbar | Centered full floating bar | Compact floating bar | Compact header/menu |
| Search | Full search input | Collapsible/shorter | Icon expands to input |
| Channels | Hover/click dropdown | Click dropdown | Tap selector |
| Channel cards | 4 per row | 2 per row | 1 per row; 2 if readable |
| Global Calendar | Month/week grid | Adaptive grid | Agenda/compact view |
| Channel navigation | Horizontal floating bar | Horizontal | Scrollable horizontal |
| Metric strip | 4 across | 2x2 if needed | 2x2 or compact rows |
| Blueprint | 2–3 columns | 2 columns | 1 column |
| Ideas | 2–3 card columns | 2 columns | 1 column |
| Script editor | Wide content area | Full width | Full width, compact controls |
| Competitor row | Horizontal row | Horizontal row | Stacked compact row |

## 22. Visual QA Checklist

- [ ] Topbar is visually centered and not stretched full-screen on desktop.
- [ ] Topbar remains usable at common laptop widths.
- [ ] No old sidebar remains in the simplified primary shell.
- [ ] No Quick Add or notification bell remains in the primary shell.
- [ ] Channels dropdown opens with mouse, keyboard and touch.
- [ ] Home has compact channel cards and embedded Global Calendar.
- [ ] Four channel cards fit on supported desktop widths without cramped text.
- [ ] Calendar event labels remain readable and identify channel without colour alone.
- [ ] Channel header and navigation hierarchy is clear.
- [ ] Metrics appear once only.
- [ ] Blueprint is compact and readable.
- [ ] Ideas cards are not overloaded.
- [ ] Idea page makes script the primary working area.
- [ ] Script editor remains readable in dark and light themes.
- [ ] Competitor rows show useful information without card clutter.
- [ ] Glass surfaces maintain contrast over different content backgrounds.
- [ ] Mobile layout has no hover-only interaction or horizontal page overflow.
- [ ] Keyboard focus is visible and ordered logically.
- [ ] Reduced motion is respected.

## 23. Design Approval Boundary

This document defines the intended structure, visual direction, wireframe anatomy and interaction model. It does not constitute final pixel-perfect approval.

Before full implementation, validate at least these three high-fidelity screens:

1. Home (topbar, channel cards and Global Calendar).
2. Channel Overview (identity header, channel navigation, metrics, Blueprint and preview calendar).
3. Individual Idea (working title, main title, description and Script Editor).

These screens validate most of the design system and information hierarchy before applying the style to the entire application.

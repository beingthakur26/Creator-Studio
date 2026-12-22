# Creator Studio — Specification Pack

**Version:** 1.0  
**Prepared:** 22 December 2026  
**Status:** Planning baseline — not implementation authorization  
**Product direction:** Minimal multi-channel Creator Workspace  
**Visual direction:** Teal + Graphite, selective glassmorphism, Onest + DM Mono

## Documents

1. [Master Product Requirements Document](01_MASTER_PRODUCT_REQUIREMENTS.md) — product scope, modules, screens, features, workflows, permissions, and acceptance criteria.
2. [AI & Automation Specification](02_AI_AUTOMATION_SPECIFICATION.md) — AI capabilities, agents, tools, triggers, approval gates, permissions, workflows, and failure handling.
3. [Technical Architecture Document](03_TECHNICAL_ARCHITECTURE.md) — current technical baseline, target architecture, data model, relationships, APIs, security, integrations, and infrastructure.
4. [UI/UX Wireframe Specification](04_UI_UX_WIREFRAME_SPECIFICATION.md) — navigation, screen wireframes, components, responsive behaviour, visual tokens, interactions, and accessibility.

## How to read this pack

- **Current / confirmed** means identified in the read-only codebase audit supplied on 21 December 2026. It does not mean runtime-tested during that audit.
- **Target / proposed** means the intended simplified product described by the product owner. It is not yet implemented or approved for implementation.
- **Preserve / hide** means remove a feature from the simplified interface while keeping its existing data and implementation intact until a separate migration/deletion decision is approved.
- **New / proposed** means a capability that needs design and implementation work.
- Any route explicitly called **proposed** must be checked against the actual router before implementation.

## Source and verification boundary

These documents are based on the user's Creator Studio codebase audit and the design decisions recorded in the conversation through 22 December 2026. The audit was a static inspection. It reported 119 files under `src/`, 14 Firestore collections, 13 AI tasks, 8 test files and 27 passing unit tests in a prior Phase 6 verification. Live OAuth, Google API, AI provider, webhook, Firestore emulator and browser visual checks were not performed as part of that audit.

The documents intentionally do not claim that proposed UI changes, AI import intelligence, global search enhancements, or new competitor detail routes already exist.

## Non-goals of this pack

- It does not implement or modify the application.
- It does not authorize deleting Firestore collections, user records, existing repositories, APIs or integrations.
- It does not authorize changing the existing Firestore schema or 11-stage video workflow.
- It does not choose a commercial SaaS or multi-tenant business model.
- It does not claim live production readiness.

## Recommended project-folder placement

Copy the four specification files and this README into a folder such as:

```text
creator-studio/
└── docs/
    └── product-specifications/
        ├── README.md
        ├── 01_MASTER_PRODUCT_REQUIREMENTS.md
        ├── 02_AI_AUTOMATION_SPECIFICATION.md
        ├── 03_TECHNICAL_ARCHITECTURE.md
        └── 04_UI_UX_WIREFRAME_SPECIFICATION.md
```

Keep this pack as the planning baseline. Decide implementation order only after reviewing the documents together.

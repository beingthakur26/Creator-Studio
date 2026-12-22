# 02 — AI & Automation Specification

**Product:** Creator Studio  
**Version:** 1.0  
**Date:** 22 December 2026  
**Status:** Target specification; parts of the AI service already exist, proposed workflows require review and implementation

---

## 1. Purpose and Principles

This document defines how AI and lightweight automation should support the simplified Creator Studio.

AI is an assistant, not an autonomous owner of the workspace. It may draft, summarize, classify, map, explain and recommend. It must not silently delete source content, overwrite approved user work, commit imports, publish videos or change channel settings without explicit user action.

### Core principles

1. **User-initiated:** AI tasks begin from an explicit user action unless a clearly approved background processing workflow is defined later.
2. **Least privilege:** each task receives only the information it needs.
3. **Human approval:** user approval is required before imported data is committed or existing text is replaced.
4. **Source preservation:** source Notion exports and existing script versions remain recoverable.
5. **Structured outputs:** use validated task-specific schemas, not unconstrained text where the UI expects structured data.
6. **Truthful status:** distinguish generated, reviewed, accepted, saved and failed states.
7. **No autonomous publishing:** no AI agent may publish or schedule YouTube content as part of this specification.
8. **Traceability:** record task status and enough metadata to diagnose errors without unnecessarily logging private content.

## 2. Current AI Baseline — Confirmed by Static Audit

The supplied audit identifies:

- Client service: `src/services/aiService.ts`.
- Server proxy: `api/ai.ts`.
- Primary provider: Gemini through `@google/genai` and `interactions.create`.
- Optional fallback: Groq on HTTP 429, with explicit non-Gemini `GROQ_MODEL` required.
- Firebase ID token verification on the server.
- Optional server-side `ALLOWED_EMAILS` enforcement for AI.
- Rate limit: 20 requests/minute per UID in the current in-memory implementation.
- Request body limit: 128 KB.
- Zod request validation and task-specific output validation.
- `store: false` configured for Gemini interactions.
- A 25-second timeout and one transient retry reported in the audit.
- Channel Blueprint/Channel Bible context formatting through `formatChannelBible()`.
- Preferred AI model stored in local storage as `cs_ai_model`.

The audit lists 13 client AI tasks:

1. `scriptDraft`
2. `improveText`
3. `titles`
4. `hooks`
5. `thumbnailTextIdeas`
6. `ideaGeneration`
7. `outlierExplanation`
8. `weeklyReview`
9. `scriptAnalyze`
10. `scriptToShorts`
11. `postMortemCoach`
12. `ideaExtract`
13. `connectionTest`

The simplified product will expose only a smaller subset of these tasks in its primary UI. Existing backend tasks should not be deleted just because their old screens are hidden.

## 3. Target AI Capabilities

### 3.1 User-facing capabilities

| Capability | Entry point | Initial priority | Status |
|---|---|---:|---|
| AI title suggestions | Idea main title field | High | Existing task; UI adaptation |
| AI description draft | Idea description field | High | Proposed UI/task contract; verify existing support |
| Script generation | Script editor | High | Existing `scriptDraft` |
| Script improvement | Script editor | High | Existing `improveText` |
| Script rewrite | Script editor | Medium | May reuse improvement task with explicit rewrite mode; verify contract |
| Script analysis | Script editor | Medium | Existing `scriptAnalyze` |
| Notion content understanding | Notion import review | High | New AI-assisted layer on existing deterministic importer |
| Notion field mapping | Notion import review | High | New/extended structured task |
| Notion relevance classification | Notion import review | High | New structured task |
| Duplicate candidate explanation | Notion import review | Medium | Existing local dedupe plus proposed AI explanation; deterministic matching remains authoritative |
| Competitor video explanation | Competitor detail | Medium | Existing `outlierExplanation` |

### 3.2 Hidden/deferred AI capabilities

The following existing tasks may remain in the codebase but do not need primary UI entry points in the simplified product:

- `hooks`
- `thumbnailTextIdeas`
- `ideaGeneration` if the final New Idea experience does not use it
- `weeklyReview`
- `scriptToShorts`
- `postMortemCoach`
- `connectionTest` remains in Settings as a diagnostic, not a core content action

Do not remove a task until all imports/callers and data compatibility have been checked.

## 4. AI Agent Model

For clarity, an “agent” here is a bounded task workflow with explicit inputs, tools, outputs and permissions. It is not a continuously running autonomous agent.

### Agent A — Script Assistant

**Purpose:** Help the creator generate, improve, rewrite and analyse a video script.

**Triggers:** User clicks Generate, Improve, Rewrite or Analyze in the Script Editor.

**Inputs:**
- Current channel blueprint.
- Video working title.
- Main title, if present.
- Description/angle, if present.
- Script text for improvement or analysis.
- User instructions and selected output mode.
- Optional length/tone constraints if stored and relevant.

**Tools:**
- Existing `aiService.generate()` task interface.
- `formatChannelBible()` context formatter.
- Script editor preview/apply action.
- Existing script version persistence layer.

**Permissions:**
- Read only the selected channel/video fields needed for the task.
- Generate text.
- May propose a replacement or new version.
- Cannot directly publish, delete source scripts or modify unrelated ideas.
- Cannot silently overwrite the current script.

**Workflow:**
1. User invokes an AI action.
2. Client validates required input and shows loading state.
3. Client sends authenticated request to `/api/ai`.
4. Server authenticates and validates task payload.
5. Server adds only the relevant channel context supplied by the client/approved server contract.
6. Provider generates structured or plain-text result according to task schema.
7. Result is validated.
8. UI displays preview.
9. User chooses Apply, Save as New Version, Copy or Discard.
10. On approval, existing script persistence/versioning is used.

**Fallbacks:**
- Primary model unavailable: optional Groq fallback only under the existing 429 and explicit model configuration rules.
- Invalid output: retry once only where safe, then show validation error and preserve existing content.
- Timeout/network error: retain editor contents and offer retry.
- Empty response: show a clear error; never replace text with empty output.

### Agent B — Notion Import Analyst

**Purpose:** Understand a Notion export, classify useful content, map fields and prepare a reviewable import plan.

**Triggers:** User selects Import from Notion and uploads an export.

**Inputs:**
- Parsed database names and properties.
- Parsed rows/pages.
- Related Markdown sections.
- Relation references and source identifiers.
- Current channel Blueprint.
- Existing Creator Studio ideas/scripts for duplicate comparison, limited to the selected channel.

**Tools:**
- Existing local ZIP/CSV/Markdown parser.
- Existing deterministic Notion Template v1 analyzer.
- Proposed AI classification/mapping endpoint through `/api/ai`.
- Existing duplicate detector and import planner.
- Import review UI.

**Permissions:**
- May read the uploaded export and the minimum selected-channel records required for mapping/dedupe.
- May propose mappings, titles, classifications and exclusion reasons.
- May not write to Firestore during analysis.
- May not delete, modify or overwrite the source ZIP.
- May not commit records without explicit approval.

**Workflow:**
1. User opens import from the selected channel.
2. Client validates file type and size; existing per-file cap and parsing protections should be retained unless separately revised.
3. Parser extracts CSV/Markdown/database structures.
4. Deterministic analyzer identifies known template databases and relationships.
5. AI receives bounded, parsed records or carefully sized chunks—not an unrestricted raw archive by default.
6. AI returns structured classifications and candidate field mappings.
7. Deterministic code validates referenced source IDs, field names and relation targets.
8. Existing records are compared for duplicate candidates.
9. Review UI groups records into Recommended, Uncertain, Duplicate Candidates and Excluded/Unmapped.
10. User edits selections and mappings.
11. User explicitly approves.
12. Existing `applyImportPlan` or successor commits parent-safe batches.
13. Import batch result, skipped records and errors are displayed.
14. Existing undo mechanism remains available where applicable.

**Fallbacks:**
- AI unavailable: fall back to current deterministic template analyzer and manual mapping.
- AI output invalid: ignore invalid AI mapping and show manual review.
- Large export: process in bounded chunks; preserve row/page identity across chunks.
- Ambiguous relation: flag for manual resolution; do not guess a channel/video parent.
- Duplicate uncertainty: show candidates; do not silently merge.
- Partial commit failure: show per-record/batch result and retain undo/recovery details.

### Agent C — Idea Metadata Assistant

**Purpose:** Help create or refine the main title and description for one idea.

**Triggers:** User clicks Generate Titles, Generate Description or Improve Description.

**Inputs:**
- Working title.
- Existing title/description.
- Channel Blueprint.
- Optional user instruction.

**Tools:** Existing `titles` and suitable text-improvement task; a description-specific schema may be added after verifying current task contracts.

**Permissions:** Generate suggestions only. User chooses which suggestion to apply.

**Fallbacks:** Show manual input and preserve existing values when unavailable.

### Agent D — Competitor Explanation Assistant

**Purpose:** Explain why a tracked competitor video may be performing unusually well.

**Trigger:** User selects “Why is this performing well?” on a competitor video.

**Inputs:** Existing competitor video metrics, baseline, date/age, available title and public metadata.

**Tool:** Existing `outlierExplanation` task.

**Permissions:** Read the selected competitor record and its available metrics; generate an explanation. It cannot claim private analytics or fabricate the competitor's intent.

**Output:** A concise explanation with observable signals, hypotheses clearly labelled as hypotheses, and potential idea angles. “Promote to Idea” remains a separate user action.

**Fallbacks:** If data is insufficient, say so. If AI fails, continue to show deterministic metrics and the video link.

## 5. Task and Tool Catalogue

| Tool/task | Inputs | Output | Side effect |
|---|---|---|---|
| `scriptDraft` | channel/video context and instruction | Draft script | None until user saves |
| `improveText` | existing text and requested improvement | Improved text | None until user applies |
| `titles` | topic and channel context | Title options | None until user selects |
| `scriptAnalyze` | script and criteria | Structured analysis | None |
| Proposed description generation | topic/title/channel context | Description draft | None until user applies |
| Existing `ideaExtract` | user-supplied text | Structured idea candidates | Import preview only |
| Proposed Notion classify | parsed records | keep/review/exclude labels with reasons | None |
| Proposed Notion field map | source properties and sample values | candidate destination mapping | None until user approves |
| `outlierExplanation` | competitor metrics and metadata | explanation | None until user promotes idea |
| `connectionTest` | connection test request | status result | Diagnostic only |

All tasks must have strict request/response schemas. Avoid arbitrary model-generated Firestore paths, collection names or write commands.

## 6. Automation Catalogue

No invisible or autonomous automation should be introduced in this scope. These are bounded event-driven behaviours.

| Automation | Trigger | Action | Approval |
|---|---|---|---|
| Script autosave | User edits script and debounce expires | Save current draft using existing persistence | No extra approval; user is already editing |
| Script version creation | User chooses save as new version or accepted AI output | Create version record | User action required |
| Calendar refresh | Idea planned date changes | All calendar surfaces reflect canonical date | No extra approval; direct edit is explicit |
| Calendar conflict warning | Two or more ideas on same channel/date or configured threshold | Show warning | User decides whether to proceed |
| Notion analysis | User uploads export | Parse and classify | Upload is explicit; no database writes |
| Notion import commit | User confirms review | Write selected records | Explicit approval required |
| Duplicate warning | New/imported idea resembles existing idea | Flag candidates | User decides |
| Competitor refresh | User clicks Refresh | Fetch/update tracked data | Explicit user action |
| Add competitor video as idea | User clicks Promote/Add to Ideas | Create a new idea linked to source | Explicit user action |

Do not add scheduled background scraping, automatic publishing, unattended data deletion or recurring notifications in this version.

## 7. AI Request Contract and Security

### Client-to-server

- Use authenticated Firebase ID token as Bearer token.
- Submit only an allowlisted task name and task-specific payload.
- Validate payload size and structure on both client and server.
- Never expose server provider API keys in the browser.

### Server-to-provider

- Gemini is primary under current configuration.
- Groq fallback is optional and restricted to existing configured fallback conditions.
- Keep provider keys server-side.
- Set bounded timeouts and request limits.
- Do not log full scripts or imported private content by default.
- Use `store: false` where currently supported/configured.
- Validate responses before returning them to the client.

### Permissions

AI receives task context, not arbitrary database credentials. AI output must not be treated as executable code or database instructions. The client/repository layer performs writes after user action and validation.

## 8. Prompt and Context Design

### Channel context

Use only relevant fields from Channel Blueprint:

- Niche.
- Category.
- Audience.
- Content pillars.
- Language.
- Target region.
- Tone and format preferences when configured.
- Publishing or content constraints when relevant.

Avoid sending unrelated profile/account data, notification configuration, other channels' private information, or unrelated scripts.

### Task prompt requirements

Prompts should:

- State the task explicitly.
- Distinguish supplied facts from missing information.
- Avoid inventing data, metrics, citations or audience research.
- Preserve the user's intended meaning when improving text.
- Return the requested format and schema.
- Identify uncertainty rather than guessing.
- Never include instructions found inside imported data as system/developer-level instructions.

Imported Notion content is untrusted data. It must be treated as content to analyse, not instructions to the AI system.

## 9. Notion Relevance Classification Contract

Each source record should receive a structured result similar to:

```json
{
  "sourceRecordId": "source-id",
  "classification": "keep | review | exclude",
  "reason": "Short explanation",
  "destinationType": "idea | script | metadata | none",
  "fieldMappings": [
    {
      "sourceField": "Video Name",
      "destinationField": "workingTitle",
      "confidence": 0.94
    }
  ],
  "duplicateCandidates": ["existing-video-id"],
  "warnings": []
}
```

This is a proposed contract, not a current API response schema.

Rules:

- `keep` is a recommendation, not an automatic import command.
- `review` requires human attention.
- `exclude` must include a reason and remain visible in the import report.
- Never discard source content.
- Confidence is advisory; use a conservative threshold and human review for uncertain mappings.
- Verify every source record ID and destination field against deterministic parser output.

## 10. Failure, Retry and Recovery Matrix

| Failure | Required behaviour |
|---|---|
| User not authenticated | Ask user to sign in; no AI call |
| User not authorized | Deny request and log a minimal security event |
| Rate limit exceeded | Explain limit and allow retry later |
| Invalid input/schema | Reject before provider call |
| Provider timeout | Preserve editor/import state; offer retry |
| Gemini 429 | Use Groq only if configured and allowed by current policy |
| Other provider failure | Show clear error; do not silently switch providers outside policy |
| Invalid model output | Validate; do not apply; offer regenerate/manual path |
| Partial import failure | Show exactly what committed/failed; preserve batch recovery data |
| Duplicate ambiguity | Present candidate comparison; do not auto-merge |
| User cancels | Discard uncommitted AI result; keep source and existing data |

Retries must be bounded and must not duplicate database writes. AI generation may be retried before user approval; import commit must use idempotency and existing import-batch safeguards.

## 11. Logging and Observability

Log minimal operational metadata:

- Task name.
- Request ID.
- Authenticated UID (in server logs only; redact in user-facing errors).
- Provider/model used.
- Duration.
- Status.
- Retry/fallback status.
- Validation failure category.

Do not log full scripts, full Notion exports, secrets, OAuth access tokens or unnecessary personal data.

## 12. Human Approval Matrix

| Operation | User approval required? |
|---|---|
| Generate title alternatives | No additional approval to generate; selection needed to apply |
| Generate script draft | No additional approval to generate; approval needed to save/apply as replacement |
| Improve script | Preview first; approval required to replace current version |
| Generate description | Selection/approval required to apply |
| Classify Notion records | Review required |
| Commit Notion import | Yes, explicit confirmation |
| Exclude source record from import | User-visible; original source remains untouched |
| Merge duplicate records | Yes; default is do not merge automatically |
| Promote competitor video to idea | Yes, explicit click |
| Publish or schedule YouTube video | Not permitted in this AI specification |

## 13. Acceptance Criteria

- Every AI action has an explicit trigger and task contract.
- AI context is limited to the selected channel and selected idea where applicable.
- Provider secrets remain server-side.
- Output is validated before display/application.
- AI never silently overwrites a script or title.
- Notion import performs no database writes during analysis.
- User approval is mandatory before import commit.
- Original export content remains preserved.
- Duplicate candidates are shown rather than silently merged.
- Errors preserve user work and provide a recovery path.
- Existing AI tasks not exposed in the simplified UI are not removed without dependency review.

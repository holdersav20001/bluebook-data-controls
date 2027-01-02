# 01. Operating model

**Status — Proposed enterprise operating model.** The synthetic Bluebook V2 demonstration establishes the interaction baseline and illustrates control, coverage and incident logic. It is a local application with no live AWS connection. This brief proposes the business responsibilities, decision rights and evidence obligations for a workplace implementation. The [reconstruction brief](../../DESIGN.md), [platform review](../Platform-Review.md), [functional requirements](02-functional-requirements.md) and [user interface](11-user-interface.md) provide the baseline and design trace.

## Purpose and outcomes

A data quality operator should be able to identify a failed expectation, find the affected target and consumers, identify the accountable owner and verify recovery with evidence. Maintainers need to reuse governed definitions while controlling where and when each assignment applies. Business owners need to understand the consequences of approving a change, accepting an exception or prioritising remediation. Audit staff need to reconstruct what decisions were made, what evidence was available and what versions actually executed.

Measure outcomes in a pilot through detection-to-triage time, time to ownership, aged unresolved issues, comparable recovery verification, coverage gaps by criticality, repeat failures and cost per evaluated target. Use immutable event timestamps and a published reporting window. Establish baselines and business-approved targets before using these measures for performance decisions.

## Roles and decision rights

| Role | Accountability and permitted work |
|---|---|
| Operator | Triage quality signals and execution faults for authorised domains. Open or link cases, add notes, record investigation evidence, raise escalation and propose recovery. |
| Investigator | Own the evidence trail, validate correlation or AI findings, identify a confirmed problem and propose closure. Own the case even when engineering work is delegated. |
| Producer or data engineer | Maintain technical metadata, propose specifications and assignment changes, provide reconciliation and recovery evidence, and implement approved remediation through the delivery process. |
| Data steward | Maintain business terms, review mappings and ownership, propose control or coverage policy changes, and resolve discovery conflicts with the producer. |
| Business data owner | Own quality expectations, criticality and business risk for a domain. Approve eligible contracts, classifications and waivers within delegated authority, and obtain consumer input for breaking changes. |
| Independent approver | Review the exact proposed version, compatibility, test evidence, effective date and impact. Approve or reject within an authorised scope. The same person cannot propose and approve the same release decision. |
| Consumer or report owner | Confirm expectations and deadlines, identify affected reporting or business processes, and attest to actual batch consumption when available. |
| Auditor or risk reviewer | Inspect authorised versions, decisions, waivers, exports and replayable evidence. Audit access does not imply permission to view sensitive source rows. |
| Platform operator and administrator | Maintain integrations, permissions, notification routing, reliability and retention. Production scheduling remains with the authorised EventBridge operating process. Service identities receive only the permissions needed for their functions. |

A person may hold more than one role. Evaluate domain, environment and record scope in addition to role. Log delegated, break-glass and privileged actions with the acting identity and reason. Assign an owner or a visible triage queue when ownership is unknown. Read access, approval and production permissions remain independently enforceable.

## Operating workflows

### Maintain and activate expectations

1. Discovery captures source evidence and proposes new or changed metadata. The producer and steward reconcile conflicting records, confirm stable identities and give significant changes an effective date. Consumer representatives review changes to their contracts.
2. The maintainer drafts a specification, reusable control definition or target-specific link. A definition contains allowed logic and parameter types. A link pins specific approved versions and carries actual threshold values and scope.
3. The reviewer compares the proposed and current versions, checks compatibility and tests, and records a reason and effective date. Published definitions and specifications keep their history. Assignments remain pinned until a separately approved revision takes effect. Classifications, policies, contracts and waivers have their own decision and effective-state rules.
4. A production plan resolves the approved, published, active and effective configuration applicable to one target and batch date. EventBridge initiates scheduled production execution. Platform automation handles bounded retries and records each attempt. The first complete validated attempt becomes authoritative. A delegated data owner may approve a historical correction that names the expected canonical batch, replacement bindings and reason. EventBridge recovery automation admits a distinct logical batch for the same business window. After result acceptance, a governed update supersedes the canonical batch pointer and preserves the authoritative attempt and provenance of each batch. An approval does not grant its holder the ability to submit a production run. Bluebook exposes status, plan preview, manifests and history. Sandbox simulation uses a separate authorised execution path. The workspace excludes shift handover, file delivery management and operator-triggered production execution.

### Triage, investigate and verify

1. An operator checks freshness, execution outcome, evaluation completeness and technical quality separately. Official changes and derived incidents come from the authoritative attempt of the canonical batch for each business window. The operator sees comparison caveats on window, population, rule revisions and waiver versions. Success indicates execution completed and can coexist with Red quality. Incident counts report failing control assignments, with Amber and Red treated as exceptions.
2. The operator inspects the run, affected attributes, direct evidence and candidate dependencies. A derived incident is one affected dataset/run pair. A tracked incident is a managed work item with owner, state and notes. Investigations are optional and may span multiple signals while retaining each scope and run comparison.
3. Deterministic correlation proposes originating, propagated, related, independent or recurring failures and identifies known issues. An operator reviews the provenance, time and consumed batch before confirming a group or cause. An investigation records evidence and a decision. A confirmed underlying issue may become a problem with one or more remediation actions.
4. A remediation action links to a change request and external work item where needed. Once implemented, the investigator links later authoritative, comparable Green evidence covering the original required checks. Missing or unscored required checks block recovery verification. If a check is retired or replaced, the delegated owner must approve its successor or equivalent evidence under the closure policy and capture the rationale. Reducing the population through a waiver or loosening a threshold requires an explicit comparison caveat and cannot by itself establish recovery. Service delivery and approval states remain distinct from verified recovery.

### Manage accepted exceptions

A waiver is a time-boxed acceptance of a specified risk. It records the affected scope, deterministic applicability condition, control/assignment version or compatibility rule, owner, independent approver, reason, effective interval, review date and remediation reference. An expiry reopens operational attention when the underlying issue persists. Renewal is a new decision. Reviewers and operators see both raw and adjusted results, their denominators, applicable waiver versions and an explanation of which records were excluded. Coverage applicability exemptions are a separate policy decision and must not silently follow from a quality waiver.

## Ownership decisions before pilot

| Decision | Accountable business owner | Evidence needed |
|---|---|---|
| Scope and scoring | Domain data owners | Approved rules for worst status, unscored outcomes, exact thresholds, incomplete checks and recovery comparability. |
| Coverage and waiver policy | Data governance lead and delegated approvers | Versioned applicability rules, deduplication, precedence, exclusions, expiry and review cadence. |
| Priority and escalation | Operations lead with domain and consumer owners | Agreed technical severity versus business priority, timing and routing, escalation and service objectives. |
| Data and release authority | Engineering and governance leads | Chosen authority for proposals, release approvals, promotion and rollback, with documented conflict resolution. |
| Evidence and AI adoption | Risk lead and AI governance owner | Authorised evidence classes, retention, human oversight, release evaluation criteria and a disabled-by-default pilot boundary. |

The [metadata extraction guide](../Metadata-Extraction.md) informs producer and steward workflows. The [Neptune and Agentic RAG proposal](../Neptune-GraphRAG.md) informs historical investigation ownership and evidence review.

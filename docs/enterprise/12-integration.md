# 12 · Integration architecture

[Specification index](README.md) · Proposed contracts for platform engineering and consuming teams

## Service boundaries

Use a modular application and separately permissioned workers initially. Keep state changes that need atomicity inside PostgreSQL. Split services when ownership, isolation or measured scaling requires it. The browser has no database credentials or Glue submission route.

```mermaid
flowchart LR
  UI[Operations and maintenance] --> API[Scoped API]
  API --> DB[(PostgreSQL)]
  EB[EventBridge] --> A[Admission and orchestration]
  A --> DB
  A --> G[Glue PySpark]
  S[Bound source snapshots] --> G
  G --> E[(S3 evidence)]
  E --> Q[Queue and reconciler]
  Q --> V[Validation and publication]
  V --> DB
  DB --> O[Outbox relay]
  O --> P[Projections and notifications]
  P --> N[(Neptune)]
  P --> T[Case system adapter]
  API --> R[Read-only investigation tools]
  R --> N
  R --> DB
```

Inventory collectors submit versioned observations to the catalogue intake service. It validates identity, origin and observation time before publication. Run a separate import path for dbt artefacts, Glue definitions, source schemas and runtime lineage as defined in [discovery](04-metadata-discovery.md). A discovered test remains a candidate until approved. Neither graph updates nor S3 object arrivals start a production control job.

## HTTP contract

Proposed base path `/api/v1/scopes/{scope_id}`. Resolve identity from the workplace identity provider. Authorise scope, object, action and returned fields on every request. Dates are business dates. Instants are UTC with an explicit Z suffix. Use half-open windows. IDs are opaque. Represent high-precision decimal parameters as validated strings.

| Method and relative path | Input and response |
|---|---|
| GET datasets | Filter by owner, tag, source kind and text. Return IDs, published version, pending count and latest observation. |
| GET dataset-versions/{id}/attributes | Return ordered fields, source types, precision, scale, nullability, tags and approved and pending links with parameters. |
| POST controls/{id}/versions | Create a draft from a named base revision. Return 201, Location and ETag. Keep published versions readable. |
| POST assignments | Bind a control version to a dataset version and optional attribute version. Validate typed parameters against the selected operator. Return the draft and a preview of policy matches. |
| POST revisions/{id}/decisions | Accept decision, rationale and evidence references. Check separation of duties, dependencies and effective interval. Return the recorded decision and publication state. |
| GET incidents | Filter by business window, dataset, transition, severity and owner. Return run date first, dataset, run ID, exception and evaluation counts, changed attributes and case links. |
| GET logical-batches and GET logical-batches/{logical_batch_id} | Search by occurrence, window, target or admission state. Show readiness history, deadline, missing roles and reason even when no run exists. Include release and attempt links once admitted. |
| GET runs/{id} | Return admission context, attempt, release, operand evidence, authority and supersession state, evaluations, transitions and permitted evidence references. |
| GET coverage and GET coverage/{dataset_version_id} | Require policy context and as-of time. Return requirements, approved matches, pending matches, waived and uncovered obligations with reasons. |
| POST investigations | Accept incident IDs, optional attribute and evaluation references, title and owner. Return case ID and revision. |
| POST investigations/{id}/tasks | Start an authorised evidence investigation. Return 202 and task URI. GET that URI for progress and POST to its cancel action to stop. |
| POST observations | Service identity only. Deduplicate by producer and observation ID. Return intake receipt and resolution state. |

For lists default to 50 and cap at 200. Use stable compound ordering such as run time descending then run ID. Bind opaque cursors to filters, scope, entitlement version and read checkpoint. Return `items`, `next_cursor`, `as_of` and `fresh_through`. Expired cursors require refresh. Fetch nested evaluation lists separately for large runs.

Example assignment request for an illustrative range operator. The compiler validates decimal strings and converts them to typed bounds before execution. Its approved definition owns the parameter names and types. The UI renders those inputs when the maintainer selects the operator.

```json
{
  "dataset_version_id": "00000000-0000-4000-8000-000000000001",
  "attribute_version_id": "00000000-0000-4000-8000-000000000002",
  "control_version_id": "00000000-0000-4000-8000-000000000003",
  "parameters": {"min": "0.00", "max": "100000.00"},
  "green_percent": 95,
  "amber_percent": 90,
  "effective_from": "2027-01-01T00:00:00Z"
}
```

Require an Idempotency-Key for commands. Store the key, principal, scope, route, request digest and committed response reference in the write transaction. Reauthorise replay. Reject changed content under the same key with 409. Retain keys beyond the agreed retry horizon and enforce permanent business uniqueness independently. Require If-Match on existing-resource changes and decisions. Use 428 for missing and 412 for stale preconditions. Return 422 for invalid parameters with field paths, 401 for missing authentication, 403 for denied actions, 404 for invisible objects and 429 or 503 with Retry-After for temporary limits. Errors include stable code, safe message and correlation ID.

## Scheduled execution and result exchange

1. Resolve the registered [EventBridge schedule](https://docs.aws.amazon.com/scheduler/latest/UserGuide/managing-schedule.html) and occurrence. Deduplicate against the business occurrence key described in [execution](05-control-execution.md). Persist preflight diagnostics even if no attempt can start.
2. Write immutable plan and snapshot references, verify them, then commit admission and submission intent. Clean up unreferenced staged objects after the reconciliation grace period. Send [StartJobRun](https://docs.aws.amazon.com/glue/latest/webapi/API_StartJobRun.html) the approved job identity, run correlation ID and manifest reference. Keep credentials and row values out of arguments. On timeout reconcile provider history against the intent before retry. Escalate unresolved ambiguity to platform support.
3. Write versioned results under a scope and attempt prefix, then publish the terminal manifest last. Treat [S3 notifications](https://docs.aws.amazon.com/AmazonS3/latest/userguide/EventNotifications.html) as wake-ups. Reconcile overdue intents, provider completion and manifests periodically. A provider success alone cannot publish quality.
4. Stage and validate outcomes against every expected assignment and operand. Quarantine conflicting deliveries. Commit receipt, accepted results, conditional authority selection and corresponding events consistently. A correction requires the additional window decision in [governance](10-security-governance.md). A Red result is a valid quality observation.
5. The reference [compiler](../../bluebook-v2/rules.js) emits `bluebook.glue.v1` with target, batchDate and rules. Map each linkId and revision through an explicit migration crosswalk. The [runner](../../bluebook-v2/glue_job.py) supplies report counts and statuses. Preserve those original reports as historical evidence. Missing snapshot, release or approval provenance prevents automatic promotion. Introduce the new manifest as a separate version and run both readers during migration.

## Reliable event delivery

Use a [transactional outbox](https://docs.aws.amazon.com/prescriptive-guidance/latest/cloud-design-patterns/transactional-outbox.html). Each business stream has one revision sequence within scope. Publish a versioned event name. Example first event on an authority stream follows.

```json
{
  "event_id": "00000000-0000-4000-8000-000000000010",
  "scope_id": "00000000-0000-4000-8000-000000000011",
  "stream_id": "00000000-0000-4000-8000-000000000012",
  "stream_revision": 1,
  "event_type": "batch.authority_selected.v1",
  "recorded_at": "2027-01-02T02:17:10Z",
  "payload": {
    "logical_batch_id": "00000000-0000-4000-8000-000000000013",
    "run_id": "00000000-0000-4000-8000-000000000014",
    "release_id": "00000000-0000-4000-8000-000000000015",
    "evidence_id": "00000000-0000-4000-8000-000000000016"
  }
}
```

Consumers persist event ID and checkpoint with their local change where possible. For Neptune apply deterministic vertex and edge IDs, verify the write, then advance the external checkpoint. Replay after interruption must converge. Ignore verified duplicates, buffer revision gaps and request replay. Quarantine contradictory revisions or unsupported major versions with an alert and trace ID. Permit additive optional fields. Test old and new consumers before retiring a version.

Use distinct events for canonical window changes, incident transitions, approval publication and case state. Notify from canonical transitions only. For Jira or ServiceNow agree which system owns each field. Default Bluebook to evidence and recovery, the ticket system to external assignment and workflow. Persist correlation before dispatch, resolve timed-out creates by that key, suppress echoed updates and reconcile drift daily. Show pending sync and last error without blocking investigation. Send restricted deep links and minimal counts. Replay projections with external side effects disabled.

Maintain an optional reporting projection in partitioned S3 tables for historical analysis. Reconcile aggregate counts to PostgreSQL by scope, date and authority revision. Label freshness. Keep the operational API usable when analytics, graph, ticketing or model services are unavailable.

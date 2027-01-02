# 10 · Security, governance and audit

[Specification index](README.md) · Proposed control design · Accountable owners: security lead and data governance lead

The current [local server](../../bluebook-v2/serve.mjs) supports a shared demonstration workspace. Its writable collection endpoint, local operator identity and browser approval logic are unsuitable for production. Place the enterprise API, database and access checks behind a managed identity boundary. Do not publish a production copy of the demo server.

## Trust boundaries

- Authenticate staff through the approved enterprise identity provider. Map immutable subject IDs and managed group memberships to scoped grants. Keep provider tokens out of browser storage where possible using a server session with Secure, HttpOnly cookies, appropriate SameSite policy and CSRF checks on writes. Validate issuer, audience, expiry and session revocation. Apply enterprise MFA and session policy.
- Resolve environment and scope from authorised membership at the API. A URL, job argument, AI tool request or browser filter cannot grant access. Deny by default. Match action, classification, domain, environment, record and purpose before listing, counting, exporting or joining.
- Apply defence in depth at storage boundaries. Use separate workload roles and PostgreSQL row policies on scoped tables, including association tables. Bind scope inside each transaction and reset pooled connections. The app role must not own tables, be a superuser or have BYPASSRLS. Check owner behaviour and FORCE ROW LEVEL SECURITY where relevant. See [PostgreSQL row security](https://www.postgresql.org/docs/current/ddl-rowsecurity.html).
- Use private service connectivity, encrypted connections and storage, managed secrets and distinct keys or access policies by environment. Rotate and revoke credentials through the workplace process. Prefer temporary workload credentials and review grants regularly. See [AWS IAM guidance](https://docs.aws.amazon.com/IAM/latest/UserGuide/best-practices.html).
- Require Neptune authentication and separate query and projection credentials. Authorise every path, edge, count and evidence reference in the application. A database permission alone does not establish business access. See [Neptune IAM policies](https://docs.aws.amazon.com/neptune/latest/userguide/iam-data-access-policies.html).

## Proposed permission matrix

Map these capabilities to workplace groups before go-live. Treat them as permission sets. Having two roles must never allow self-approval of the same change.

| Actor | Permitted within scope | Explicit boundary |
|---|---|---|
| Viewer or auditor | Read permitted versions, decision history and masked evidence | No writes or raw extracts by default |
| Operator or investigator | Open and assign cases, record evidence, decisions and remediation, request AI assistance | No production job start, threshold edit or own waiver approval |
| Maintainer or steward | Draft definitions, assignments, tags, mappings and tests | No publication of own changes |
| Accountable owner or approver | Decide on reviewed versions, policy applicability, contracts and exceptions | Cannot approve own work or bypass failed gates |
| Platform administrator | Manage environment, identity mappings and integrations | No implicit authority to approve business rules or see restricted records |
| Scheduler and publisher | Invoke release workflow and read eligible approved versions | No editing or approval of catalogue records |
| Glue execution role | Read the specified plan and approved targets, write attempt-scoped output | No publication or approval rights |
| Ingestion and projection workers | Validate results or project committed metadata under separate roles | Cannot alter release history or manufacture approvals |
| AI or MCP client | Invoke delegated read tools under current user permissions | No writes, production execution, elevated traversal or direct database credentials |

Support teams may inspect operational diagnostics only. Emergency access requires a recorded incident, time-limited grant, independent review and expiry. Never create an operator shortcut for a production rerun. Platform recovery follows a separately governed automation process.

## Governance decisions

**Source of truth.** The proposed enterprise catalogue in PostgreSQL owns approved identities, versions, policies and assignments. Git stores reviewed operator implementation, test fixtures, proposed configuration and exports of released bundles. A Git merge can submit a draft. An approved catalogue transaction activates a version. Reject imported edits against stale revisions and display the current diff. Do not enable both systems to independently publish.

**Approval transaction.** Authenticate and re-authorise, compare the expected revision, reject a maker approving their own record, validate compatibility and tests, inspect dependency impact and require a reason for rejection. Capture an effective interval and revalidate pinned versions. Commit the version, decision, audit record and outbox event atomically. Stale decisions fail with a conflict and a refreshed diff. Withdrawing an approval ends future eligibility and preserves prior evidence.

**Policies and terms.** A steward proposes an applicability rule, business term, mandatory checks, owner, reason and review period. Preview affected files, fields, existing assignments and gaps before approval. Deduplicate identical requirements while retaining every policy justification. Incompatible requirements go to a conflict queue. No AI suggestion, inherited tag or threshold recommendation can publish an assignment. Track both coverage and actual execution eligibility.

**Exemptions.** Record waiver ID, target and assignment scope, versioned typed predicate, reason, approval, start, exclusive end, owner, review date and remediation reference. Reject an unbounded or ambiguous predicate. Resolve overlaps deterministically and count an excluded record once per evaluation. Keep the raw numerator, denominator and status, approved exclusions and adjusted result separately. A zero eligible denominator has no score. Display expired waivers and automatically remove their effect from subsequent applicable batches. An alert suppression changes routing only. It never changes the underlying score, coverage or evidence.

## Sensitive data and retention

| Data class | Default treatment | Decision required before production |
|---|---|---|
| Catalogue and business definitions | Restrict descriptions, identifiers and lineage by scope | Classification owner and export rights |
| Raw failed rows, source values and logs | Excluded from routine results, notifications, prompts and graph | Separate approved investigation purpose, masking and deletion period |
| Plans, result summaries and evidence | Versioned, encrypted, permission-checked on each read | Retention by dataset, replay window and legal holds |
| Audit and security events | Append-only application writes and independent protected archive | Audit access, retention, regulatory obligations and restoration tests |
| AI tasks, excerpts and indexes | Minimise, redact, partition and expire derived copies | Approved endpoint, region, logging and retention policy |

Generate exports on the server using the same access rules as the list. Prevent spreadsheet formula execution in untrusted text. Log row count, filters and requester. Use short-lived retrieval grants and recheck access on download. Never put source data in public examples or telemetry. Revoke cached results and search entries when access or classification changes. Resolve deletion requests and legal holds through the workplace records process, including backups and derived indexes. No universal retention period is assumed.

## Production trust boundaries

Separate the admission service, Glue worker, result validator and authority publisher. Admission can freeze a release and submit it. Grant workers read access per approved operand and write access to their attempt prefix only. The validator checks the expected writer, scope, object versions, content digests, plan membership, snapshot bindings and outcome counts before issuing a receipt. The publisher can select an eligible receipt under a conditional transaction. Isolate sandbox and shadow credentials, output namespaces and notification routes. A shadow receipt can never qualify for production selection.

A policy owner defines correction eligibility. An independent delegated approver reviews the proposed replacement, reason and expected canonical batch. The platform service applies that decision once after validation, conditionally replacing the window pointer only if it still matches. Record both batch IDs, approval, receipt and decision in audit and publish the change through the outbox. A stale pointer requires fresh review. Operators have no submission permission.

Treat raw reconciliation mismatches and join keys as restricted evidence. Set an expiry at collection, purge derived copies and grants on expiry subject to hold, and preserve a redacted audit reference. A missing or expired artefact must display as unavailable.

## Audit and assurance

Record audit ID, UTC time, scope, subject type and ID, actor or workload identity, delegated user, request and correlation IDs, operation, previous and new revision references, outcome, reason, applicable policy version and evidence references. Capture access denials, exports, role changes, waiver review, publication, AI tool invocation and human override. Separate security telemetry from business history and redact sensitive request values. Refuse governance writes if their audit record cannot commit.

Test with two isolated scopes, colliding names, one explicitly shared dependency and a revoked role. Exercise deep links, aggregate counts, faceted filters, CSV, notifications, graph traversal, AI caches and direct API requests. Verify delegated tools cannot expand scope or write. Test out-of-date approvals, duplicate submissions, token expiry and loss of the audit sink. Log findings and require the security and data owners to accept the control evidence before release. See [acceptance](14-acceptance.md).

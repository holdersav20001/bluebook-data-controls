# 07 · Agentic RAG architecture

[Specification index](README.md) · Proposed design · Accountable owner: investigation product owner

## What the operator should get

Given a file or attribute incident, return an evidence-backed comparison of plausible causes, affected consumers, relevant previous cases and the next check most likely to reduce uncertainty. The operator can investigate manually when the service is disabled. A complete answer can legitimately be “insufficient evidence”. Bluebook must never require a model judgement to run a control, detect a failure, approve a change or verify a recovery.

**Current boundary.** The [prototype](../../bluebook-v2/operations.js) assembles evidence and rule-based assessments. The graph, model, tool service, live evidence ingestion and orchestration below are future work. See the [worked investigation](../Metadata-Extraction.md#agentic-rag-investigation-workflow).

## One orchestrator, specialised retrieval

Start with a single orchestration service. It owns the case context, approved tools, execution budget and audit trail. It can request a model-generated plan or revise an existing plan after each tool result. The service validates every request and owns all connections. Independent specialist agents are optional later experiments under the same authorisation and budget.

| Question | Cheapest sufficient path | Escalation |
|---|---|---|
| How many controls failed? | Read the authoritative batch aggregate | Display the exact number and evidence link directly |
| What is the approved definition? | Fetch the version pinned by the release | Search policy text for an explanation |
| Where does this field originate? | Parameterised Neptune traversal at the run time | Join manifest evidence to check actual consumption |
| What resolved a similar case? | Search reviewed findings and runbooks | Filter evidence by graph neighbourhood and business term |
| Why did quality deteriorate? | Compare consecutive eligible results | Let the agent choose among graph, code, deployment and document tools |

**GraphRAG** retrieves evidence along relationships. **Agentic RAG** chooses and sequences the evidence checks. The two combine when a graph result changes what the orchestrator investigates next. No document search is required to answer an exact count.

## Execution contract

1. **Bind.** An authorised operator selects Start AI investigation on a case. Resolve scope, field versions, run IDs, permissions, question and comparison time. Reject ambiguous targets. Each request gets a task ID distinct from the investigation ID. Pin the valid-time instant, recorded-time cutoff and graph checkpoint across every retrieval step. Flag any source unable to honour that context as incomplete. A repeated request with the same idempotency key resolves to the existing task only after checking current rights. Suppress cached output after entitlement changes and require a fresh authorised investigation before redisplay.
2. **Baseline.** Load the pinned versions, scores, row counts, exclusions, observed freshness and completeness of both runs. Show changes to rule or population before describing a trend. If identity cannot be resolved, stop and ask for the missing selection.
3. **Plan.** Record proposed checks as a short list of objectives, named tools and evidence needed. Require an alternative explanation, such as a threshold change or changed population, for a suggested cause. Keep the plan visible in the full-page case.
4. **Retrieve.** Validate the next tool, scope, arguments, deadline and remaining budget. Re-evaluate permissions on every call. Fetch only scoped facts. A model never supplies executable SQL, openCypher, Python or an arbitrary URL.
5. **Evaluate.** Match returned versions, denominators and time intervals. Record contradictions and missing data. Revise the plan only when another permitted check could change the conclusion. Skip repeated calls with identical normalised inputs and source checkpoints.
6. **Report.** Validate every cited observation against the retrieved evidence and current entitlements. Require numeric statements to originate from deterministic tools. Suppress unsupported claims. Store the evidence references, redacted report, versions, timings and stop reason. A human accepts, corrects or rejects each proposed finding.
7. **Decide.** Decisions, grouping, remediation and closure use the ordinary human workflow. The agent has no state-change tool. Retain reviewer feedback in the evaluation set only after access and data-quality review.

### State and limits

Task transitions are Queued → Running → Completed, Partial, Cancelled or Failed. Persist a checkpoint after each call. A worker lease prevents duplicate continuation. Resume under the original task budget and current permission set. Cancellation stops new calls and drops late model replies. No partial finding can be silently promoted to a confirmed cause.

Initial limits per task are 12 tool calls including retries, three graph hops per direction per traversal, 50 authorised neighbours per page, and 90 seconds wall time including model calls. A per-environment monetary ceiling and token limits must be set before enabling the model. Stop at the first limit. Return a visible reason such as SUPPORTED, NO_NEW_EVIDENCE, BUDGET, DENIED, CANCELLED or SOURCE_UNAVAILABLE. A denied target yields no information about its existence.

## Tool service and optional MCP adapter

Expose the same versioned read services to the built-in orchestrator and, after review, to authenticated MCP clients. Resolve scope and user server-side. Pagination tokens bind the query, identity and snapshot. Restrict each tool to typed inputs, fixed query templates and bounded outputs.

| Tool | Input beyond case context | Result |
|---|---|---|
| get_file_specification | Dataset version | Schema and applicable contracts |
| get_attribute_lineage | Field version, direction, depth | Visible paths, time intervals, source references, graph checkpoint |
| get_control_results | Run, assignment, comparison window | Counts, rates, versions, exclusions and completeness |
| get_control_definition | Control version and assignment revision | Operator, thresholds and permitted parameters |
| get_recent_changes | Target IDs and time bounds | Reviewed changes and confirmed deployments |
| get_glue_job_metadata | Job and run reference | Script revision, stage times and sanitised log excerpts |
| get_dbt_model | Project, resource ID and invocation | Compiled expression, dependencies and tests |
| find_similar_incidents | Terms, source, control, dates | Reviewed outcomes and permitted case references |
| get_business_impact | Field version and batch | Potential consumers and observed consumption separately |
| get_investigation_evidence | Evidence IDs | Authorised facts and versioned source links |

Every response carries evidence ID, origin, source version, observed time, retrieval time, scope, completeness and permitted facts. A stale graph or missing manifest cannot yield a definitive zero-impact conclusion. Never expose a count of hidden branches.

### Retrieval and model boundaries

Index reviewed cases, approved runbooks and versioned policies by paragraph or decision. Preserve section, effective time, audience, owner and withdrawal status. Use exact term and ID lookup first, optional semantic ranking second. Apply access and validity filters before retrieval and again before display. Remove withdrawn content from indexes and invalidate affected caches. Treat all retrieved text as untrusted, including instructions in code comments. See [OWASP on indirect prompt injection](https://genai.owasp.org/llmrisk/llm01-prompt-injection/).

An approved model endpoint such as Amazon Bedrock is a candidate subject to region, data-use, logging and privacy review. Use an adapter so a deterministic test double can exercise branching without cloud access. Never send raw policyholder records, credentials, entire scripts or unrestricted logs. Store tool decisions and evidence references for audit, without private model reasoning.

## Worked branch and review criteria

NET_PREMIUM falls from 100% to 78%. If thresholds and populations are comparable, examine the two input fields used in subtraction. If only discount quality declined, check the actual deployed discount logic and supplying batch. If both inputs are healthy, inspect joins, filters, type conversions and the dbt expression. If the graph is unavailable, show the two known results and the missing path. Identical aggregate rates cannot prove the same records failed.

Show **observations**, **possible causes**, **counterevidence**, **potential and verified impact**, **unknowns** and **recommended next checks** separately. Each citation opens the permitted evidence at the original version. A user may dispute a citation without changing the original observation.

Before enabling assisted mode, compare a frozen set of adjudicated cases against manual review and fixed retrieval. Include unrelated simultaneous failures, missing mappings, misleading documents and revoked access. Measure correct cause suggestions, unsupported claims, citation validity, missed dependencies, abstention, time to useful evidence and cost. Block release on disclosure, unauthorised action or fabricated evidence. Re-run after any model, prompt, index or tool change. See [acceptance](14-acceptance.md) and [security](10-security-governance.md).

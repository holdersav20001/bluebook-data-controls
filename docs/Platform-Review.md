# Bluebook platform review and enterprise design priorities

**Status — Proposed direction for review.** This document captures the full set of recommendations for evolving Bluebook beyond a data controls application. The examples, thresholds, dates, priorities and volumes are illustrative. The proposed capabilities are not a list of features already deployed.

Given the existing AWS Glue, PySpark, dbt and Neptune estate, I would consider the following areas before committing to a final design. The central design decision is how to identify, version and connect metadata so operators can reconstruct what happened, understand who was affected and verify that a problem has been resolved.

This review complements the [current application design](../DESIGN.md), [metadata extraction guide](Metadata-Extraction.md) and [Neptune and Agentic RAG proposal](Neptune-GraphRAG.md). The final section outlines the proposed **comprehensive enterprise architecture and functional design specification** for the next phase.

## Contents

1. [Data observability](#1-data-observability)
2. [Intelligent anomaly detection](#2-intelligent-anomaly-detection)
3. [Data reconciliation](#3-data-reconciliation)
4. [Data contracts](#4-data-contracts)
5. [Temporal knowledge graphs](#5-temporal-knowledge-graphs)
6. [Data quality incident correlation](#6-data-quality-incident-correlation)
7. [Business glossary and semantic layer](#7-business-glossary-and-semantic-layer)
8. [Data control effectiveness](#8-data-control-effectiveness)
9. [Data quality simulation and control testing](#9-data-quality-simulation-and-control-testing)
10. [Data issue and remediation management](#10-data-issue-and-remediation-management)
11. [Data quality exceptions and waivers](#11-data-quality-exceptions-and-waivers)
12. [Data quality scoring and business impact](#12-data-quality-scoring-and-business-impact)
13. [Metadata discovery for reporting tools](#13-metadata-discovery-for-reporting-tools)
14. [AI governance and evaluation](#14-ai-governance-and-evaluation)
15. [MCP servers and reusable AI tools](#15-mcp-servers-and-reusable-ai-tools)
16. [Data quality as code](#16-data-quality-as-code)
17. [Scalability and cost](#17-scalability-and-cost)
18. [How I would evolve the navigation](#18-how-i-would-evolve-the-navigation)
19. [What I would prioritise now](#19-what-i-would-prioritise-now)
20. [The architecture I would ultimately aim for](#20-the-architecture-i-would-ultimately-aim-for)

## 1. Data observability

Current controls are predominantly predefined rules. Some data-quality problems occur even when every predefined control passes.

Consider a daily policy file.

| Measurement | Normal | Today | Status |
|---|---:|---:|---|
| Record count | 1,200,000 | 720,000 | 🔴 Red |
| Average premium | £450 | £890 | 🔴 Red |
| Null percentage | 0.2% | 0.3% | 🟢 Green |
| Distinct customers | 850,000 | 520,000 | 🔴 Red |
| Cancellation rate | 3.2% | 14.8% | 🔴 Red |
| Schema changes | 0 | 0 | 🟢 Green |

Every individual record could be valid, yet the dataset could be fundamentally wrong.

I would introduce the **five pillars of data observability** into Bluebook.

| Pillar | What to monitor |
|---|---|
| Freshness | When data was last successfully refreshed |
| Volume | Unexpected increases or decreases in records |
| Distribution | Unexpected changes in attribute values |
| Schema | Structural and data type changes |
| Lineage | Upstream and downstream dependencies |

I would also add reconciliation and consistency as explicit monitoring categories.

**Priority — Essential**

## 2. Intelligent anomaly detection

At present, a maintainer might configure a control such as “Record count must be between 900,000 and 1,500,000.”

The business may experience seasonal fluctuations, weekends, month-end processing and year-end adjustments. Dynamic baselines can take these patterns into account.

| Attribute | Baseline methodology |
|---|---|
| Record count | Rolling historical average |
| Total premium | Same weekday comparison |
| Claims volume | Seasonal trend |
| Average transaction amount | Statistical distribution |
| Null percentage | Historical tolerance |
| Distinct values | Cardinality trend |
| Processing duration | Historical execution profile |

The application could recommend thresholds based on historical behaviour.

I would introduce three types of controls.

- **Static controls** use explicitly defined business rules.
- **Dynamic controls** calculate thresholds using historical statistics.
- **Anomaly controls** use statistical methods or machine learning to detect unusual behaviour.

Review automatically recommended thresholds before they become operational. I would use statistical methods for this before considering large language models.

**Priority — High**

## 3. Data reconciliation

This is potentially a very important omission, particularly in insurance or financial services. Operators need to establish whether processing stages have lost, duplicated or incorrectly transformed data.

```mermaid
flowchart LR
    A[Oracle Source] --> B[S3 Raw]
    B --> C[Glue Clean]
    C --> D[dbt Enriched]
    D --> E[Reporting]

    A -. Reconcile .-> B
    B -. Reconcile .-> C
    C -. Reconcile .-> D
    D -. Reconcile .-> E
```

### Example reconciliation

| Stage | Records | Total premium |
|---|---:|---:|
| Oracle source | 1,000,000 | £500m |
| S3 raw | 1,000,000 | £500m |
| Glue clean | 999,500 | £499.8m |
| Rejected records | 500 | £0.2m |
| Reconciled difference | 0 | £0 |

The clean output and the rejected records together account for the source totals. A zero difference explains the movement of records. The 500 rejected records still warrant quality review.

Support the following forms of reconciliation.

- Record count reconciliation.
- Financial control totals.
- Distinct key reconciliation.
- Source-to-target reconciliation.
- Rejected record reconciliation.
- Cross-system reconciliation.
- Aggregated reconciliation.
- Business-rule-adjusted reconciliation.

The knowledge graph could identify candidate reconciliation points automatically. Extend the generic control model to support **multi-dataset controls**, retaining one primary target per Glue control job. Each comparison should identify the matching reference datasets and batch versions.

**Priority — Essential**

## 4. Data contracts

A data contract formally defines expectations between a producer and its consumers. The existing file specifications already provide part of this capability.

| Contract component | Example |
|---|---|
| Dataset | FACT_POLICY_CLEAN |
| Producer | Policy Administration |
| Consumer | Finance Reporting |
| Schema version | 3.2 |
| Primary key | POLICY_NUMBER |
| Mandatory attributes | 14 |
| Expected refresh | Daily before 06:00 |
| Minimum completeness | 99.95% |
| Minimum uniqueness | 100% |
| Retention | Business-defined |
| Classification | Confidential |
| Breaking change notice | 30 days |
| Business owner | Head of Policy Operations |
| Technical owner | Data Engineering |

When someone proposes a schema change, Bluebook could identify which contracts and consumers would be affected. This would integrate particularly well with Neptune and the change approval process.

**Priority — High**

## 5. Temporal knowledge graphs

Include historical relationships in the Neptune design from the beginning. Metadata relationships will change over time.

| Date | Source attribute | Transformation | Target |
|---|---|---|---|
| January | GROSS_PREMIUM | Gross minus discount | NET_PREMIUM |
| February | GROSS_PREMIUM | Gross minus discount minus tax | NET_PREMIUM |
| March | BASE_PREMIUM | Base minus discount | NET_PREMIUM |

An investigation into a January incident must use the January relationships. Otherwise, the AI could investigate the wrong transformation.

Support **bitemporal metadata** by recording both dimensions of time.

- **Valid time** records when the relationship existed in the business or technical environment.
- **Recorded time** records when Bluebook learned about the relationship.

This would allow operators to ask the following questions.

> Show me the complete lineage of NET_PREMIUM as it existed on 15 January.

> What changed between the last successful run and the first failed run?

A late correction must preserve what Bluebook showed at the time of the original investigation as well as the corrected history.

**Priority — Essential architectural decision**

## 6. Data quality incident correlation

Extend the grouped investigation proposal to distinguish between the following classifications.

- Original failures.
- Propagated failures.
- Related failures.
- Independent failures.
- Recurring failures.
- Previously known issues.

Track previously known issues separately so that an operator can see whether a suspected or confirmed problem already has an owner.

| Incident | Dataset | Classification |
|---|---|---|
| INC-001 | POLICY_SOURCE | Suspected originating failure |
| INC-002 | POLICY_CLEAN | Potential propagated failure |
| INC-003 | POLICY_ENRICHED | Potential propagated failure |
| INC-004 | FINANCE_REPORT | Potential propagated failure |
| INC-005 | CUSTOMER_MASTER | Independent failure |

The operator could receive a summary like this.

> 37 incidents detected across 18 datasets.
>
> 4 suspected originating failures.
>
> 29 potentially propagated failures.
>
> 4 independent incidents.

Reliable correlation could significantly reduce operational workload. Start with deterministic graph traversal, timing correlation and statistical analysis before asking the Agentic RAG service to investigate further. A shared dependency supports a hypothesis. Operators should review the evidence before grouping cases or confirming a cause.

**Priority — High**

## 7. Business glossary and semantic layer

Different systems may refer to the same business concept using different names.

| System | Attribute |
|---|---|
| Oracle | POL_ID |
| PostgreSQL | POLICY_NO |
| S3 | POLICY_NUMBER |
| dbt | POLICY_IDENTIFIER |
| Reporting | POLICY_REFERENCE |

All five might represent the same business concept. The knowledge graph could connect them through a business glossary.

```mermaid
graph TD
    A[Business Term: Policy Identifier]
    A --> B[Oracle POL_ID]
    A --> C[PostgreSQL POLICY_NO]
    A --> D[S3 POLICY_NUMBER]
    A --> E[dbt POLICY_IDENTIFIER]
    A --> F[Reporting POLICY_REFERENCE]
    A --> G[Business Key Policy]
    G --> H[Not Null]
    G --> I[Unique]
    G --> J[Valid Format]
    style A fill:#dcecff,stroke:#075ec8
```

Once these mappings are established, AI could help identify the following issues.

- Inconsistent business definitions.
- Missing controls.
- Different thresholds for equivalent attributes.
- Potentially duplicated datasets.
- Inconsistent calculations.
- Missing ownership.
- Unclassified sensitive information.

This would make coverage more informative. Validate mappings with business owners because similar names do not necessarily imply equivalent business concepts. For example, uniqueness may apply to a policy master record while a transaction table legitimately contains several rows for one policy.

**Priority — Essential**

## 8. Data control effectiveness

Organisations frequently overlook whether their controls are useful. With thousands of controls, some could be redundant, incorrectly configured or generating excessive noise.

Introduce a **Control Effectiveness** dashboard.

| Control | Executions | Failures | Confirmed issues | False positives |
|---|---:|---:|---:|---:|
| DC-001 | 365 | 12 | 11 | 1 |
| DC-002 | 365 | 0 | 0 | 0 |
| DC-003 | 365 | 185 | 3 | 182 |
| DC-004 | 365 | 48 | 45 | 3 |

The system could highlight the following issues.

- Controls generating excessive false positives.
- Controls that have never failed and merit review.
- Controls with duplicate functionality.
- Controls with obsolete thresholds.
- Controls that are too permissive.
- Controls consistently failing without corrective action.
- Controls monitoring retired attributes.
- Controls whose parameters conflict with schema constraints.

A control that has never failed may still be valuable. Assess its effectiveness against known and simulated defects. Distinguish unreviewed failures from confirmed false positives.

**Priority — High**

## 9. Data quality simulation and control testing

Before approving a new control or changing an existing one, an approver should be able to understand its consequences.

Imagine changing the minimum permitted premium from £0 to £10. Bluebook could evaluate the proposed rule against authorised historical data.

| Assessment | Existing control | Proposed control |
|---|---:|---:|
| Records evaluated | 1,000,000 | 1,000,000 |
| Failed records | 500 | 18,500 |
| Pass rate | 99.95% | 98.15% |
| Status | 🟢 Green | 🔴 Red |
| Additional exceptions | — | 18,000 |

The colours assume example thresholds appropriate to this control. The approver could compare the affected population before making a decision.

Introduce the following testing capabilities.

- Historical backtesting.
- Synthetic test data.
- Positive and negative test cases.
- Boundary-value testing.
- Regression testing.
- Shadow evaluation.
- Comparison of control versions.

Run these evaluations through a separate authorised testing service. Preserve the EventBridge-controlled production execution model.

**Priority — High**

## 10. Data issue and remediation management

Distinguish between four separate business entities.

| Entity | Purpose |
|---|---|
| Incident | An observed quality failure |
| Investigation | Examination of one or more incidents |
| Problem | A confirmed underlying issue that may cause recurring incidents |
| Remediation | Work required to resolve the underlying problem |

```mermaid
flowchart TD
    A[Incident 1] --> D[Investigation]
    B[Incident 2] --> D
    C[Incident 3] --> D
    D --> E[Confirmed Problem]
    E --> F[Remediation Action]
    F --> G[Change Request]
    G --> H[Deployment]
    H --> I[Recovery Verification]
    I --> J[Closure]
    style E fill:#ffdddd,stroke:#b52538
    style J fill:#e3f7ec,stroke:#147347
```

This would allow integration with existing workplace systems such as ServiceNow, Jira or Azure DevOps. The record of the confirmed cause, corrective action and subsequent recovery would also provide valuable historical knowledge for Agentic RAG investigations.

**Priority — High**

## 11. Data quality exceptions and waivers

There will be situations where the business temporarily accepts a known data-quality failure.

> A legacy administration system cannot supply customer date of birth for policies written before 1995.

Use a formal mechanism to manage these exceptions.

| Field | Example |
|---|---|
| Exception ID | EXC-001 |
| Dataset | CUSTOMER_MASTER |
| Attribute | DATE_OF_BIRTH |
| Control | DC-001 |
| Reason | Historical source limitation |
| Condition | Policy inception before 1995 |
| Approved by | Data owner |
| Effective date | 01/01/2027 |
| Expiry date | 30/06/2027 |
| Review frequency | Monthly |
| Remediation reference | PRB-001 |

Retain both raw and adjusted results.

| Measurement | Result |
|---|---:|
| Raw completeness | 92% |
| Completeness after approved exclusions | 99.8% |
| Approved exclusions | 78,000 |

Display the denominator and applicable waiver version alongside each rate. This prevents accepted exceptions from concealing the underlying quality of the data.

**Priority — Essential**

## 12. Data quality scoring and business impact

A failure on a regulatory reporting attribute may be considerably more important than a failure on an optional descriptive attribute.

Assess these factors separately.

- Technical data quality.
- Business criticality.
- Regulatory impact.
- Consumer impact.
- Operational urgency.

| Dataset | Quality | Criticality | Downstream consumers | Priority |
|---|---|---|---:|---|
| Regulatory reporting | Amber | Critical | 8 | P1 |
| Policy payments | Red | Critical | 12 | P1 |
| Marketing preferences | Red | Medium | 2 | P3 |
| Historical archive | Red | Low | 0 | P4 |

Govern the prioritisation rules. Retain the existing Green, Amber and Red technical statuses and introduce a separate **business impact priority**. This helps operators decide which incidents to investigate first and explains why an Amber regulatory issue might precede a Red archive issue.

**Priority — High**

## 13. Metadata discovery for reporting tools

The Glue, PySpark and dbt inventory should extend to the systems that consume the data. Depending on the workplace technology stack, investigate extracting metadata from the following sources.

- Power BI.
- Tableau.
- Amazon QuickSight.
- Excel reporting models.
- Stored procedures.
- Database views.
- APIs.
- Machine-learning models.
- Regulatory reporting applications.

Otherwise, the knowledge graph could identify a downstream table but remain unable to identify the business processes that consume it.

The most valuable impact assessment might be:

> This failed attribute contributes to the monthly financial return due tomorrow.

A statement about a deadline requires a current reporting calendar. Confirm actual consumption of the affected batch before reporting a downstream error as fact.

**Priority — High**

## 14. AI governance and evaluation

Introduce a separate governance framework for Agentic RAG. Every AI investigation should record the following information.

| Information | Purpose |
|---|---|
| Model and version | Reproducibility |
| Prompt template version | Change management |
| Tools invoked | Auditability |
| Evidence references | Verification |
| Metadata versions | Historical accuracy |
| Execution duration | Performance |
| Token consumption | Cost management |
| Findings | Investigation record |
| Human assessment | Quality evaluation |
| Incorrect recommendations | Continuous improvement |
| Stop reason | Agent execution monitoring |

Maintain a library of historical investigations with known outcomes to evaluate the agents. Include these measures.

- Correct identification of root causes.
- Unsupported conclusions.
- Missed dependencies.
- Incorrect impact assessments.
- Time saved per investigation.
- Cost per investigation.
- Human acceptance of recommendations.
- Ability to recognise insufficient evidence.

Test malicious or misleading instructions embedded in retrieved documents, code comments and logs. Require the agent to treat these as untrusted content. Verify that the agent cannot use retrieved content to expand its permissions or perform a production action.

**Priority — Essential before production AI**

## 15. MCP servers and reusable AI tools

Investigate **Model Context Protocol (MCP)** as a way to expose authorised Bluebook capabilities through a controlled set of tools that different AI agents can use.

| Tool | Function |
|---|---|
| `get_file_specification` | Retrieve a versioned specification |
| `get_attribute_lineage` | Retrieve authorised Neptune relationships |
| `get_control_results` | Retrieve historical evaluations |
| `get_control_definition` | Retrieve control logic and parameters |
| `get_recent_changes` | Identify relevant changes |
| `get_glue_job_metadata` | Retrieve job information |
| `get_dbt_model` | Retrieve model metadata |
| `find_similar_incidents` | Retrieve previous incidents |
| `get_business_impact` | Retrieve downstream dependencies |
| `get_investigation_evidence` | Retrieve supporting evidence |

This could enable approved workplace assistants to interact with Bluebook without direct database access. The same underlying services could support Bluebook's own investigation agents. Make the initial tools read-only, enforce caller permissions in the service and audit the evidence returned.

**Priority — Medium to High**

## 16. Data quality as code

Given the use of dbt, PySpark and Git, consider allowing generic controls and policies to be defined through version-controlled configuration.

```yaml
control:
  code: DC-001
  name: Not Null
  version: 2
  category: Completeness
  operator: not_null

  parameters:
    treat_blank_as_null: true

  applicable_types:
    - string
    - integer
    - decimal

  governance:
    approval_required: true
    testing_required: true
```

This is an illustrative extension of the current control model. The proposed blank-string option would require explicit implementation and validation before use.

Support the following capabilities.

- Visual maintenance through Bluebook.
- YAML or JSON imports and exports.
- Git version history.
- Automated validation.
- Peer review.
- CI/CD integration.
- Promotion between development, test and production.
- Rollback to an approved version.

Establish a single authoritative source of truth to prevent the UI and Git definitions drifting apart. Define which system approves a release, how the other receives the approved version and how a conflict is resolved.

**Priority — High**

## 17. Scalability and cost

Model expected volumes before finalising the physical architecture. The following figures use one evaluation per assignment per day and 365 days per year.

| Item | Volume |
|---|---:|
| Datasets | 1,000 |
| Average attributes per dataset | 100 |
| Total attributes | 100,000 |
| Average controls per attribute | 3 |
| Control assignments | 300,000 |
| Daily evaluations at one run per day | 300,000 |
| Annual evaluations | 109,500,000 |
| Five-year evaluations | 547,500,000 |

This excludes retries, intraday processing and individual failed records. Separate the storage responsibilities accordingly.

| Storage | Responsibility |
|---|---|
| PostgreSQL | Operational metadata and governance |
| Amazon Neptune | Metadata relationships and dependency traversal |
| S3 | Historical results and evidence |
| Apache Iceberg | Large analytical result tables |
| Athena | Historical analytical queries |
| Vector index | Document retrieval and semantic search |
| CloudWatch | Operational execution logs |

Design Glue to minimise repeated scanning of datasets when evaluating hundreds of controls. Measure data scanned, shuffle volume, execution time and cost per target before deciding how to group checks.

**Priority — Essential architectural decision**

## 18. How I would evolve the navigation

The application could eventually use the following navigation structure.

| Section | Pages |
|---|---|
| **Operations** | Status changes, Incidents, Investigations, Problems, Remediation, Jobs, Runs |
| **Observability** | Freshness, Volume, Distribution, Schema drift, Anomalies, Reconciliation |
| **Catalogue** | Datasets, Attributes, Data controls, Control links, Tags, Business glossary |
| **Metadata discovery** | Sources, Extraction history, Discovered datasets, Discovered controls, Conflicts |
| **Knowledge graph** | Dataset lineage, Attribute lineage, Transformations, Impact analysis, Consumers |
| **Governance** | Coverage, Policies, Contracts, Exceptions, Approvals, Change requests, Audit |
| **Intelligence** | Ask Bluebook, Agent investigations, Recommendations, Historical knowledge |
| **Engineering** | Control testing, Simulation, Deployment history, Integration monitoring |
| **Administration** | Teams, Permissions, Configuration, Notifications, AI governance |

Make navigation role-based so an operations user sees a smaller and more relevant set of options. Keep full-page drilldowns for file and attribute records. Retain the operating model in which EventBridge schedules production jobs. Shift handovers, operator-triggered production jobs and file delivery management remain outside the proposed UI.

## 19. What I would prioritise now

Avoid implementing all of these capabilities simultaneously. The table sets out the suggested sequence. The importance column identifies decisions that need particular attention, including some that must be considered before their implementation phase.

| Priority | Capability | Importance |
|---:|---|---|
| 1 | Metadata model and unique identifiers | Essential |
| 2 | Versioning and temporal relationships | Essential |
| 3 | Glue and dbt metadata extraction | Essential |
| 4 | Attribute-level lineage | Essential |
| 5 | Generic control execution framework | Essential |
| 6 | Configurable coverage policies | Essential |
| 7 | Business glossary | Essential |
| 8 | Data reconciliation | Essential |
| 9 | Data observability | High |
| 10 | Incident correlation | High |
| 11 | Control testing and simulation | High |
| 12 | Data contracts | High |
| 13 | Neptune knowledge graph | High |
| 14 | Agentic RAG investigations | High |
| 15 | Control effectiveness monitoring | High |
| 16 | MCP integration | Medium |

## 20. The architecture I would ultimately aim for

```mermaid
flowchart TD
    A[Oracle / PostgreSQL / S3]
    B[Glue PySpark / dbt]
    C[Reporting and Business Systems]

    A --> D[Automated Metadata Discovery]
    B --> D
    C --> D

    D --> E[Metadata and Governance Repository]
    E --> F[Amazon Neptune Knowledge Graph]

    G[EventBridge] --> H[Glue Control Execution]
    E --> H
    A --> H

    H --> I[Data Quality Results]
    I --> J[Observability and Reconciliation]
    J --> K[Incident Management]

    F --> L[Agentic RAG Investigation Service]
    K --> L
    E --> L

    L --> M[Evidence and Recommendations]
    M --> N[Human Review]
    N --> O[Remediation and Recovery]
    O --> E

    style F fill:#dcecff,stroke:#075ec8
    style L fill:#fff2d7,stroke:#895100
    style N fill:#e3f7ec,stroke:#147347
```

Metadata discovery feeds governance and the knowledge graph. EventBridge initiates scheduled Glue processing using approved control releases. Observability and reconciliation surface incidents. The investigation service retrieves connected evidence and proposes next checks. Human reviewers decide what action to take, and subsequent results verify recovery.

## Next phase — comprehensive enterprise architecture and functional design specification

Before progressing much further with the application, create a **comprehensive enterprise architecture and functional design specification** covering the capabilities discussed above. Structure it as a collection of related documents.

1. Business requirements and operating model.
2. Functional requirements.
3. Logical and physical data model.
4. Metadata discovery and extraction.
5. Data control execution framework.
6. Knowledge graph and temporal lineage.
7. Agentic RAG architecture.
8. Data observability and anomaly detection.
9. Data reconciliation.
10. Security, governance and audit.
11. User interface design.
12. Integration architecture.
13. Non-functional requirements and scalability.
14. Testing and acceptance criteria.
15. Implementation roadmap.

The collection should give workplace agents a coherent blueprint for building the platform with clear boundaries between components. In that phase, an architecture lead should coordinate domain specialists and independent reviewers. Reviewers should check consistency across documents, trace requirements to acceptance criteria and identify unresolved decisions for business owners.

**The most important decision now is getting the underlying metadata model right.** The user interface, AI models and AWS services can evolve over time. Correctly capturing identities, relationships, evidence, versions and history will underpin almost every capability introduced later.

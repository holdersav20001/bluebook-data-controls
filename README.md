# Bluebook V2 • Full reference edition

[Enterprise architecture and functional design specification](docs/enterprise/README.md) - 15 linked chapters, 23 requirements, acceptance cases and the workplace implementation roadmap.

[Platform review and enterprise design priorities](docs/Platform-Review.md) — 20 recommendations, the proposed target architecture and the 15-document plan for the next design phase.

[UI specification (PDF)](docs/Bluebook-UI-Specification.pdf) · [Agent instructions (plain text)](docs/Bluebook-UI-Specification.txt) · [Reference screens](reference/)

[Amazon Neptune and Agentic RAG design proposal](docs/Neptune-GraphRAG.md) — Attribute lineage, incident investigation, policy coverage and a staged implementation plan.

[Automated metadata discovery from AWS Glue, PySpark and dbt](docs/Metadata-Extraction.md) — Extraction methods, OpenLineage, Neptune ingestion, [Agentic RAG investigation workflow](docs/Metadata-Extraction.md#agentic-rag-investigation-workflow), embedded controls and a 20-workload pilot.

![Bluebook dataset incidents](reference/02-incidents.png)

Start with [START-HERE.md](START-HERE.md) and [DESIGN.md](DESIGN.md). Clone the repository or extract the complete directory to a writable, isolated folder. The local demo requires Node.js 24 and a modern browser. It uses built-in SQLite, local fonts and generated data. No npm install, Python, network access or AWS credentials are needed to run it.

## Run from the extracted folder

    node --version
    node bluebook-v2/serve.mjs

Open [Bluebook](http://127.0.0.1:4175/) on that computer. Stop with Ctrl+C. If the port is occupied, use a different number such as 4180 after serve.mjs and change the URL and test port accordingly. A new port creates an independent SQLite database. Keep the server on loopback.

## Check the build

    node bluebook-v2/status-tests.mjs
    node bluebook-v2/glue-tests.mjs

Optional browser checks require Playwright and Chromium. With workplace approval, use a separate extracted copy and your approved registry. If a managed Chrome browser is installed, set CHROME_PATH to its executable instead of downloading Chromium.

    npm install --no-save playwright
    npx playwright install chromium
    node bluebook-v2/verify.mjs 4175

Run the last command with the local demo running on a fresh database. It checks all 17 views at two desktop sizes, navigation, search, profile and policy preview. The Python/Spark checks are separate. No AWS deployment is included or required.

## Source map

| Files under bluebook-v2 | Purpose |
|---|---|
| index.html, app.js, app.css, ui.js | Navigation, page shell, forms, visual tokens |
| grid.js, grid.css | Reusable virtualised tables, saved views and export |
| operations.js, rules.js | Status changes, grouped incidents, investigations, monitoring, typed rule compilation |
| catalogue.js, catalogue.css, admin.js | Specifications, controls, coverage, approvals and administration |
| serve.mjs, data.js | Local HTTP service, storage, revision checks and refresh |
| fixtures.json, seed.mjs | Portable example inputs and synthetic portfolio generator |
| GLUE.md, export-plan.mjs, glue_job.py, start_glue.py | Reference integration only. Do not use the submission option during evaluation |
| verify.mjs, status-tests.mjs, glue-tests.mjs, test_glue.py | Browser, aggregation, plan and Spark tests |

The art-direction/fonts directory includes the font notices. The reference directory contains screens captured at 1440 × 900 from a fresh local instance. The original database, user edits, browser state, dependencies and credentials are excluded. The fixture contains example metadata and aggregate profiles. Generated batch dates vary with first startup. The older example batches have fixed dates. Use the acceptance examples instead of requiring identical historical totals.

The current V2 brief supersedes older design concepts. The demo has no production authentication, live scheduler or results ingestion. See [the local guide](bluebook-v2/README.md) for interactions and [the integration notes](bluebook-v2/GLUE.md) for the example contract.

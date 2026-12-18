# FluxMind

**Turn evolving domain knowledge into retrieval tools for AI agents and fine-tuning data tailored to a target model.**

FluxMind watches local folders, builds a knowledge graph with links to source records, and tests what a model can answer without retrieval. Teams can use the same evidence to publish searchable agent skills, investigate conflicting facts, and decide which examples deserve a place in a training set.

[Quick start](#quick-start) · [Knowledge graph](#knowledge-graph) · [Model evaluation](#model-evaluation) · [Data handling](#data-handling)

## What makes a training example valuable?

Consider a service manual that specifies a 37-second retry interval. An agent can look up the current setting immediately. If the target model answers “10 seconds” in two closed-book trials, FluxMind can also flag the discrepancy for fine-tuning. Reviewers can inspect both replies and the original record before exporting the example. If the setting changes frequently, they can exclude it and keep using retrieval.

In a local run with **Qwen2.5-0.5B-Instruct Q4_K_M**, eight distinct synthetic candidates produced the following decisions.

| Decision | Candidates | Effect on the dataset |
| --- | ---: | --- |
| Likely knowledge gap | 3 | Included with an audit trail |
| Correct answer observed | 2 | Excluded |
| Ambiguous response | 1 | Held for review |
| Conflicting references | 2 | Held for source correction |

This example illustrates the selection process. It does not measure training gains. Two prompts cannot establish that a model lacks a fact.

## From source files to reusable assets

```mermaid
flowchart LR
    A[Source snapshots] --> B[Clean records] --> C[Deduplicated records]
    C --> D[Knowledge index]
    D --> E[Evidence graph]
    E --> F[Agent skills and tools]
    D --> G[Closed-book evaluation]
    G --> H[Review and SFT export]
```

| Layer | What FluxMind preserves or produces |
| --- | --- |
| L0 · Source | SHA-256 snapshots and file history in SQLite |
| L1 · Normalization | Consistent field names and cleaned records |
| L2 · Integration | Exact duplicate removal within each directory and source paths |
| L3 · Index | Field and keyword tags for local search |
| L4 · Graph | Entities, explicit relationships, co-occurrence and record references |
| L5 · Assets | Agent skills, standalone Python tools and supervised fine-tuning datasets |

## Quick start

Use Python 3.11 or 3.12. The browser interface and bundled examples are currently in Simplified Chinese. The frontend ships with local JavaScript dependencies and requires no Node.js build.

```bash
git clone https://github.com/shanhenianyuan/FluxMind.git
cd FluxMind
python -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
python app.py
```

On Windows PowerShell, activate the environment with `.venv\Scripts\Activate.ps1`. Open the [dashboard](http://127.0.0.1:3000/). A fresh default installation generates five synthetic collections. The index and graph work without model weights. Training candidates remain pending until you configure a model.

To work with your own files, start with separate input and storage paths and register a relative subdirectory in the dashboard. Use a fresh storage directory for each input root.

```bash
FLUX_ROOT=/data/collections FLUX_HOME=/data/fluxmind-store python app.py
```

The scanner checks enabled folders recursively every two seconds. It skips hidden entries and symbolic links. Supported formats include CSV, TSV, XLSX, JSON, JSONL, TXT, Markdown, LOG, DOCX and text-based PDF. The file limit is 32 MiB. Scanned images require external OCR.

## Knowledge graph

Open the [graph explorer](http://127.0.0.1:3000/#graph) to search entities, filter relationships, focus on neighbors and inspect the records behind an edge. For explicit relationships, import a CSV like this one.

```csv
subject,predicate,object
Gateway,depends on,Order Service
Order Service,owned by,Platform Team
```

Dashed edges indicate co-occurrence within one record. The interactive view displays up to 22 nodes and 80 edges at a time. Export the full directory graph as JSON. Record offsets refer to the matching version of `index.json`.

Each populated directory produces a portable Python query tool and an agent skill with `SKILL.md`. Both packages include the index and graph. After extracting a package, run these commands in its directory.

```bash
python query.py Gateway
python query.py --graph "Order Service"
```

## Model evaluation

Open the [training workspace](http://127.0.0.1:3000/#training). FluxMind extracts question-answer pairs, single-turn conversations, definitions and explicit triples. It merges duplicate questions with matching answers, isolates conflicting answers and screens for common sensitive patterns.

The evaluator sends two prompt variants without the reference answer. A normalized match in either response excludes the candidate. Repeated explicit uncertainty or incompatible numbers or codes can qualify an example. Ambiguous wording and inferred text definitions require review. Failed evaluations stay out of the export.

### Run the local demonstration

Stop the existing server before starting another instance. On a supported CPU platform, install the optional inference runtime.

```bash
python -m pip install --only-binary=:all: --extra-index-url https://abetlen.github.io/llama-cpp-python/whl/cpu llama-cpp-python==0.3.38
python local_qwen.py
```

The launcher downloads approximately 491 MB from the [official Qwen repository](https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF), verifies the SHA-256 digest and runs inference locally. To use another compatible model, set `FLUX_GGUF` to its path and run `python app.py`.

### Evaluate a deployed model

Leave `FLUX_GGUF` unset. Configure a Chat Completions endpoint and disable retrieval or browsing on the target deployment.

```bash
FLUX_MODEL_URL=http://127.0.0.1:11434/v1/chat/completions \
FLUX_MODEL=qwen2.5:7b FLUX_MODEL_VERSION=release1 python app.py
```

Use `FLUX_MODEL_KEY` for authentication when needed. Change `FLUX_MODEL_VERSION` when replacing deployed weights to separate cached decisions. Remote endpoints require HTTPS. Enabling an endpoint automatically sends eligible questions from registered directories and may incur charges.

### Export and verify

The SFT archive contains `train.jsonl` with user and assistant messages and a separate `audit.json` with source paths, model identity, responses and decisions. Verify the source, permissions and evaluation split before training. FluxMind prepares data and leaves training to your chosen framework.

## Data handling

Designed for trusted, single-user environments and modest collections. Keep the service on loopback. It has no built-in authentication or storage encryption. The index rebuilds in memory. Removing a directory retires its active records and retains historical snapshots. Pausing folder scans does not cancel queued evaluations. Treat exported packages as sensitive snapshots and refresh them when sources change.

## Tests

```bash
python test_agent.py
python test_training.py
```

The tests use temporary directories and cover ingestion, graph evidence, portable tools, model-specific selection, conflicts and export safeguards. The training regression suite uses a test double and requires no model download.

Third-party notices for Apache ECharts and Lucide are included in [static](static/).

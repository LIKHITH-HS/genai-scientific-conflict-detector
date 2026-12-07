# Assignment 1: Detecting Scientific Conflicts with Prompting

**Course:** Engineering with Generative AI · Winter Semester 2026/27  
**Student:** [Your Name / RPTU ID]

---

## 1. Paper Selection & Why Each Pair Is Meaningful

We selected three open-access computer science / ML paper pairs from arXiv (found via follow-up empirical critiques and benchmark re-evaluations) covering three distinct disagreement types:

1. **Pair 1 (`replication_failure`):** *Neural Collaborative Filtering* (He et al., 2017) vs. *Neural Collaborative Filtering vs. Matrix Factorization Revisited* (Rendle et al., 2020). Paper A claims learned neural interaction functions (MLP/NeuMF) outperform dot-product Matrix Factorization on MovieLens-1M and Pinterest; Paper B re-evaluates the exact same dataset splits and protocol with tuned dot-product MF and finds simple MF outperforms both.
2. **Pair 2 (`methodological_disagreement`):** *Emergent Abilities of Large Language Models* (Wei et al., 2022) vs. *Are Emergent Abilities of Large Language Models a Mirage?* (Schaeffer, Miranda, & Koyejo, 2023). Paper A treats abrupt performance jumps at scale as qualitative phase transitions; Paper B argues these jumps are induced by nonlinear or discontinuous evaluation metrics rather than changes in underlying model behavior.
3. **Pair 3 (`outdated_information`):** *Scaling Laws for Neural Language Models* (Kaplan et al., 2020) vs. *Training Compute-Optimal Large Language Models* (Hoffmann et al., 2022). Paper A prescribes scaling model size much faster than training tokens ($N \propto C^{0.73}, D \propto C^{0.27}$); Paper B updates the experiments across 400+ training runs and concludes parameters and tokens should scale equally (~1:1).

---

## 2. Prompting Strategies & Results Comparison

We kept the input abstracts (`data/inputs/pair1.txt`–`pair3.txt`) identical across two strategies:

- **Strategy 1 — Zero-Shot Direct (`prompts/strategy1_zeroshot.txt`):**
  > You are analyzing two scientific papers (Paper A and Paper B) that address the same research question. Identify the main scientific conflict between Paper A and Paper B. Return ONLY valid JSON with these exact three keys: `"conflicting_claim"` (one concise sentence), `"conflict_type"` (EXACTLY ONE of `["contradictory_results", "methodological_disagreement", "replication_failure", "definition_scope_mismatch", "effect_size_disagreement", "outdated_information"]`), and `"explanation"` (2 to 4 sentences). `{paper_texts}`
- **Strategy 2 — Structured Analysis + Worked Example (`prompts/strategy2_structured.txt`):**
  > Guides the model through 4 analysis steps before emitting JSON: (1) identify the shared research question, (2) identify Paper A's headline claim and basis, (3) identify Paper B's claim and why its conclusion diverges, and (4) map the disagreement to the most specific category (with explicit definitions for all 6 types), followed by a cross-domain time-series forecasting worked example returning the same 3-key JSON schema.

*(Run `npm run run` with your configured API key and populate the table below from `outputs/comparison_summary.md`:)*

| Pair | Strategy | Conflict Type Match? | Conflicting Claim Correct? | Explanation Quality (1–5) | Notes |
| :--- | :--- | :---: | :---: | :---: | :--- |
| Pair 1 | Strategy 1 (Zero-Shot) | [Yes/No] | [Yes/Partial/No] | [1–5] | [Fill from `outputs/pair1_strategy1_zeroshot.json`] |
| Pair 1 | Strategy 2 (Structured) | [Yes/No] | [Yes/Partial/No] | [1–5] | [Fill from `outputs/pair1_strategy2_structured.json`] |
| Pair 2 | Strategy 1 (Zero-Shot) | [Yes/No] | [Yes/Partial/No] | [1–5] | [Fill from `outputs/pair2_strategy1_zeroshot.json`] |
| Pair 2 | Strategy 2 (Structured) | [Yes/No] | [Yes/Partial/No] | [1–5] | [Fill from `outputs/pair2_strategy2_structured.json`] |
| Pair 3 | Strategy 1 (Zero-Shot) | [Yes/No] | [Yes/Partial/No] | [1–5] | [Fill from `outputs/pair3_strategy1_zeroshot.json`] |
| Pair 3 | Strategy 2 (Structured) | [Yes/No] | [Yes/Partial/No] | [1–5] | [Fill from `outputs/pair3_strategy2_structured.json`] |

---

## 3. Failure Case Analysis

[Pick at least one row from the table above where the model misclassified `conflict_type`, gave an incomplete `conflicting_claim`, or wrote a vague `explanation`. Explain **what went wrong**—for example, whether zero-shot prompting defaulted to `contradictory_results` instead of `replication_failure` / `outdated_information`, or missed experimental details absent from the abstract.]

---

## 4. Can You Identify a Scientific Conflict from Abstracts Alone?

Abstracts are usually enough to tell **that** two papers disagree on a headline claim, but **not enough to verify why they disagree or evaluate the strength of the conflict**. Across our three pairs, the decisive evidence sits inside the body and appendices rather than the abstracts:
- **Pair 1:** The abstracts state opposing winners, but only the full papers reveal how Rendle et al. recast He et al.'s "predictive factor" $k$ into embedding dimension $d=3k$ (Appendix A.3), tuned MF on a clean validation split (Appendix A.2), and pointed out test-iteration cherry-picking (Section 3.4, Table 1).
- **Pair 2:** Schaeffer et al.'s abstract summarizes metric choice, but verifying *which* BIG-Bench metrics cause the artifact (>92% from Multiple Choice Grade and Exact String Match) and how Wei et al. previously tested cross-entropy/ROUGE/BLEU (Appendix A.1–A.2) requires full-text sections and figures.
- **Pair 3:** Hoffmann et al.'s abstract omits the exact methodological root cause—that Kaplan et al. used a fixed cosine schedule length across shorter token horizons, overestimating intermediate losses (Section 2, Figure A1)—and does not provide the specific exponent tables (Table 2 vs. Kaplan Table 6).

In Assignment 2, Retrieval-Augmented Generation (RAG) over the full PDFs will allow retrieving these exact sections, equations, and tables directly.

---

## 5. AI Tools Disclosure

- **Antigravity (Google DeepMind AI assistant):** Used to scaffold the repository structure, implement the Node.js prompt runner (`src/run_prompts.mjs`), evaluation script (`src/evaluate.mjs`), unit tests (`tests/pipeline.test.mjs`), gold-label JSON schema, and report template. All paper selections, gold-label verifications, live LLM runs, manual scores, and failure analyses are verified by the author.
- **[Add the LLM model you ran in `src/run_prompts.mjs`, e.g., `gemini-2.5-flash`]:** Used as the system under test for conflict detection in Part 2.

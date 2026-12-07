# Assignment 1: Detecting Scientific Conflicts with Prompting

**Course:** Engineering with Generative AI · Winter Semester 2026/27  
**Student:** Likhith [last name / RPTU ID]

## 1. Paper Pairs and Why Each Is Meaningful

I looked for papers that re-evaluate published benchmark results or directly challenge an earlier paper's conclusion, using each later paper's title and abstract to find the earlier one it responds to. All six papers are open-access on arXiv, which Assignment 2 (RAG) needs. The three pairs cover three different disagreement types:

1. **Pair 1 (`replication_failure`):** *Neural Collaborative Filtering* (He et al., 2017) vs. *Neural Collaborative Filtering vs. Matrix Factorization Revisited* (Rendle et al., 2020). Paper A reports that MLP/NeuMF interaction functions beat dot-product matrix factorization (MF) on MovieLens-1M and Pinterest. Paper B reruns the same protocol with a properly tuned dot-product MF and finds that it outperforms both.
2. **Pair 2 (`methodological_disagreement`):** *Emergent Abilities of Large Language Models* (Wei et al., 2022) vs. *Are Emergent Abilities of Large Language Models a Mirage?* (Schaeffer et al., 2023). Paper A treats abrupt performance jumps at scale as emergent abilities. Paper B shows that, with model outputs held fixed, the jumps come from nonlinear or discontinuous metrics, and that continuous metrics give smooth scaling.
3. **Pair 3 (`outdated_information`):** *Scaling Laws for Neural Language Models* (Kaplan et al., 2020) vs. *Training Compute-Optimal Large Language Models* (Hoffmann et al., 2022). Paper A prescribes scaling parameters much faster than tokens ($N \propto C^{0.73}, D \propto C^{0.27}$). Paper B trains 400+ models and finds that parameters and tokens should scale about 1:1, so Paper A's prescription is superseded.

Each pair has a substantive, checkable disagreement, a concrete likely cause (baseline tuning, metric choice, training-schedule mismatch), and full-text PDFs for later retrieval. Gold-label JSONs with section, table, and figure citations are in `data/gold_labels/`.

## 2. Prompting Strategies and Results

Both strategies received identical abstracts (`data/inputs/pair1.txt` to `pair3.txt`, with Paper A and Paper B clearly labelled) and were run with `gemini-3.5-flash-lite`:

- **Strategy 1, zero-shot direct (`prompts/strategy1_zeroshot.txt`):** Instructs the model to identify the main scientific conflict between Paper A and Paper B and return ONLY valid JSON with three exact keys: `conflicting_claim` (one concise sentence), `conflict_type` (one of `contradictory_results`, `methodological_disagreement`, `replication_failure`, `definition_scope_mismatch`, `effect_size_disagreement`, `outdated_information`), and `explanation` (2–4 sentences), with no markdown fences or extra text, followed by the paper texts.
- **Strategy 2, structured analysis plus worked example (`prompts/strategy2_structured.txt`):** Uses the same output schema, but the model first works through four steps: (1) the shared question, (2) Paper A's claim and its basis, (3) Paper B's claim and the reason for divergence, and (4) the most specific category, using explicit definitions of all six types. A time-series worked example demonstrates the JSON format.

| Pair (gold type) | Strategy | Type match | Claim correct | Expl. (1–5) | Notes |
| :--- | :--- | :---: | :---: | :---: | :--- |
| 1 (`replication_failure`) | S1 zero-shot | No | Yes | 4 | Said `contradictory_results`, although it noted that Paper B "revisits" the experiments. |
| 1 (`replication_failure`) | S2 structured | Yes | Yes | 4 | Correct type; attributed the gap to suboptimal baseline tuning. |
| 2 (`methodological_disagreement`) | S1 zero-shot | Yes | Yes | 4 | Identified the metric artifact; claim was wordy. |
| 2 (`methodological_disagreement`) | S2 structured | Yes | Yes | 5 | Crisp claim and a concise discontinuous-vs-linear contrast. |
| 3 (`outdated_information`) | S1 zero-shot | No | Yes | 3 | Said `contradictory_results`; got the 1:1 shift but not why the 2020 rule is outdated. |
| 3 (`outdated_information`) | S2 structured | No | Yes | 3 | Said `methodological_disagreement`; inferred a "revised fitting methodology" not in the abstract. |

**Summary:** Strategy 2 raised `conflict_type` accuracy from **1/3 (33.3%)** to **2/3 (66.7%)** and mean explanation score from **3.7** to **4.0**. All six runs identified the conflicting claim correctly. With only three pairs per strategy, these differences are suggestive, not statistically meaningful.

## 3. Failure Case Analysis

- **Pair 1, Strategy 1 (`contradictory_results` instead of `replication_failure`):** Without category definitions, the zero-shot model treated any pair of opposing outcomes as generic contradictory results. It missed the cue in Paper B's abstract that it "revisit[s] the experiments of the NCF paper". Strategy 2's definitions and step-by-step comparison fixed this.
- **Pair 3, both strategies (`outdated_information` missed):** Strategy 1 again defaulted to `contradictory_results`. Strategy 2 chose `methodological_disagreement` and claimed Paper B used a "revised fitting methodology", a detail that appears nowhere in the abstract (`data/inputs/pair3.txt`). This is an ungrounded inference not present in the abstract (either drawn from prior knowledge about Chinchilla or induced by the prompt's focus on methodological differences). The abstracts also never mention the actual flaw in Kaplan et al., a fixed cosine learning-rate schedule that overestimated intermediate losses. Without it, the model could not tell that Paper B's evidence supersedes Paper A's prescription. The `outdated_information` label also depends on temporal ordering and supersession, which the abstracts only imply.

## 4. Can a Conflict Be Identified from Abstracts Alone?

Abstracts are usually enough to see that two papers disagree on a headline claim, as the correct claim identification in all six runs shows. They are not enough to verify why they disagree or how strong the evidence is. The decisive evidence sits in the bodies and appendices:

- **Pair 1:** Only the full papers show that Rendle et al. recast He et al.'s "predictive factors" $k$ as embedding dimension $d = 3k$ (Appendix A.3), tuned MF on a clean validation split (A.2), and exposed test-iteration cherry-picking (Section 3.4, Table 1).
- **Pair 2:** Verifying that more than 92% of claimed emergent abilities come from Multiple Choice Grade and Exact String Match requires Schaeffer et al.'s meta-analysis (Sections 3–4), and Wei et al.'s own test of other metrics is in Appendix A.1–A.2.
- **Pair 3:** The root cause, a cosine schedule not matched to the token horizon (Section 2, Figure A1), and the exponent comparison (Table 2 vs. Kaplan Table 6) are not in the abstract.

In Assignment 2, RAG over the full PDFs should retrieve exactly these sections, tables, and appendices as grounding evidence.

## 5. AI Tools Disclosure

- **Antigravity (Google DeepMind AI coding assistant):** Scaffolded the repository, the Node.js prompt runner (`src/run_prompts.mjs`), the evaluation script (`src/evaluate.mjs`), and unit tests (`tests/pipeline.test.mjs`), and helped draft and format this report. I selected the paper pairs, verified the gold labels against the papers, ran the live LLM experiments, assigned the manual scores, and reviewed the failure analysis.
- **`gemini-3.5-flash-lite` (Google Gemini API):** Used as the system under test for conflict detection.
- **Claude (Anthropic):** Helped condense and polish this report to the page limit.

# Detecting Scientific Conflicts with Prompting

Course project repository for **Engineering with Generative AI (Winter Semester 2026/27)** — reused across Assignments 1, 2, and 3.

## Repository Structure

```text
assignment1-conflict-detector/
├── papers/                  # 6 open-access arXiv PDFs (3 pairs)
├── data/
│   ├── inputs/              # Fixed Paper A & Paper B abstracts (identical across prompts)
│   └── gold_labels/         # Human-verified gold-label JSONs with section/table citations
├── prompts/                 # Two prompting strategies (zero-shot vs. structured + worked example)
├── outputs/                 # Generated JSON predictions + evaluation summaries
├── src/
│   ├── lib/
│   │   ├── config.mjs       # Shared constants, .env loader, CLI arg parser
│   │   └── llm.mjs          # Provider-agnostic client (Gemini, OpenAI, Groq, OpenRouter, Ollama)
│   ├── run_prompts.mjs      # Prompt experiment runner (--dry-run, --provider, --model)
│   └── evaluate.mjs         # Compares outputs/ against data/gold_labels/ -> comparison_summary.md
├── tests/
│   └── pipeline.test.mjs    # Automated unit & schema tests (node --test)
├── .env.example             # Optional environment variable template
├── .gitignore
├── package.json
└── report.md                # <= 2-page report template for Assignment 1
```

## Paper Pairs

1. **Pair 1 (`replication_failure`):**
   - Paper A: *Neural Collaborative Filtering* (He et al., 2017) — `papers/pair1_a_he2017.pdf`
   - Paper B: *Neural Collaborative Filtering vs. Matrix Factorization Revisited* (Rendle et al., 2020) — `papers/pair1_b_rendle2020.pdf`
2. **Pair 2 (`methodological_disagreement`):**
   - Paper A: *Emergent Abilities of Large Language Models* (Wei et al., 2022) — `papers/pair2_a_wei2022.pdf`
   - Paper B: *Are Emergent Abilities of Large Language Models a Mirage?* (Schaeffer, Miranda, & Koyejo, 2023) — `papers/pair2_b_schaeffer2023.pdf`
3. **Pair 3 (`outdated_information`):**
   - Paper A: *Scaling Laws for Neural Language Models* (Kaplan et al., 2020) — `papers/pair3_a_kaplan2020.pdf`
   - Paper B: *Training Compute-Optimal Large Language Models* (Hoffmann et al., 2022) — `papers/pair3_b_hoffmann2022.pdf`

## How to Run Directly in Terminal (PowerShell)

Requires **Node.js 18+** (zero external npm packages needed).

Run tests and dry-run verification:
```powershell
npm test
npm run dry-run
```

Run all 3 pairs × 2 prompting strategies by exporting your API key directly in PowerShell (provider is auto-detected from whichever key you set):

- **Google Gemini:**
  ```powershell
  $env:GEMINI_API_KEY="YOUR_KEY"
  npm run run
  ```
- **OpenAI:**
  ```powershell
  $env:OPENAI_API_KEY="YOUR_KEY"
  npm run run
  ```
- **Groq (free tier / fast):**
  ```powershell
  $env:GROQ_API_KEY="YOUR_KEY"
  npm run run
  ```
- **OpenRouter:**
  ```powershell
  $env:OPENROUTER_API_KEY="YOUR_KEY"
  npm run run
  ```
- **Local Ollama:**
  ```powershell
  $env:OLLAMA_MODEL="llama3.1"
  npm run run
  ```

This writes all 6 JSON files (`outputs/pair*_strategy*.json`), `outputs/comparison_summary.md`, and `outputs/evaluation_summary.json`. Re-run evaluation anytime (optionally after filling `data/manual_scores.json`):
```powershell
npm run evaluate
```

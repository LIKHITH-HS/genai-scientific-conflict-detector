import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { ALLOWED_TYPES, PAIRS, ROOT, STRATEGIES, parseCliArgs } from "../src/lib/config.mjs";
import { parseModelJson, resolveProviderConfig } from "../src/lib/llm.mjs";
import { evaluateOutputs } from "../src/evaluate.mjs";
import { runPipeline } from "../src/run_prompts.mjs";

const EXPECTED_PDFS = [
  "pair1_a_he2017.pdf",
  "pair1_b_rendle2020.pdf",
  "pair2_a_wei2022.pdf",
  "pair2_b_schaeffer2023.pdf",
  "pair3_a_kaplan2020.pdf",
  "pair3_b_hoffmann2022.pdf",
];

test("all 6 full-text PDFs exist and are non-empty", () => {
  for (const filename of EXPECTED_PDFS) {
    const pdfPath = path.join(ROOT, "papers", filename);
    assert.equal(fs.existsSync(pdfPath), true, `Missing PDF: ${filename}`);
    const stat = fs.statSync(pdfPath);
    assert.ok(stat.size > 100_000, `PDF looks too small: ${filename}`);
  }
});

test("gold-label JSONs satisfy schema and use distinct conflict types", () => {
  const seenTypes = new Set();
  for (const pairId of PAIRS) {
    const goldPath = path.join(ROOT, "data", "gold_labels", `${pairId}.json`);
    const gold = JSON.parse(fs.readFileSync(goldPath, "utf8"));

    for (const key of [
      "pair_id",
      "domain",
      "paper_a",
      "paper_b",
      "conflicting_claim",
      "conflict_type",
      "evidence_a",
      "evidence_b",
      "explanation",
    ]) {
      assert.ok(gold[key], `Missing "${key}" in ${pairId}.json`);
    }

    for (const side of ["paper_a", "paper_b"]) {
      assert.equal(typeof gold[side].title, "string");
      assert.equal(typeof gold[side].authors, "string");
      assert.equal(typeof gold[side].year, "number");
      assert.match(gold[side].doi_or_url, /^https?:\/\//);
    }

    assert.equal(ALLOWED_TYPES.has(gold.conflict_type), true, `Invalid conflict_type in ${pairId}`);
    assert.match(gold.evidence_a, /Section|Table|Figure|Appendix/i);
    assert.match(gold.evidence_b, /Section|Table|Figure|Appendix/i);
    seenTypes.add(gold.conflict_type);
  }
  assert.equal(seenTypes.size, 3, "Expected 3 distinct conflict types across the 3 pairs");
});

test("input abstracts and prompt templates are properly structured", () => {
  for (const pairId of PAIRS) {
    const text = fs.readFileSync(path.join(ROOT, "data", "inputs", `${pairId}.txt`), "utf8");
    assert.match(text, /=== PAPER A ===/);
    assert.match(text, /=== PAPER B ===/);
  }

  for (const strategy of STRATEGIES) {
    const template = fs.readFileSync(path.join(ROOT, "prompts", strategy.file), "utf8");
    assert.equal(template.includes("{paper_texts}"), true, `${strategy.file} missing {paper_texts}`);
    for (const allowedType of ALLOWED_TYPES) {
      assert.equal(
        template.includes(allowedType),
        true,
        `${strategy.file} missing category "${allowedType}"`
      );
    }
  }
});

test("parseModelJson handles plain JSON, markdown fences, normalization, and validation errors", () => {
  const plain = parseModelJson(
    JSON.stringify({
      conflicting_claim: "Claim A",
      conflict_type: "  REPLICATION_FAILURE ",
      explanation: "Paper B did not replicate Paper A.",
    })
  );
  assert.equal(plain.conflict_type, "replication_failure");

  const fenced = parseModelJson(
    "```json\n" +
      JSON.stringify({
        conflicting_claim: "Claim B",
        conflict_type: "outdated_information",
        explanation: "Newer evidence supersedes earlier claim.",
      }) +
      "\n```"
  );
  assert.equal(fenced.conflict_type, "outdated_information");

  assert.throws(
    () =>
      parseModelJson(
        JSON.stringify({
          conflicting_claim: "X",
          conflict_type: "unknown_type",
          explanation: "Y",
        })
      ),
    /Invalid conflict_type/
  );
  assert.throws(() => parseModelJson("{}"), /Missing or empty string field/);
});

test("parseCliArgs parses boolean flags and key-value flags", () => {
  const parsed = parseCliArgs([
    "--dry-run",
    "--skip-existing",
    "--provider",
    "openai",
    "--model=gpt-4o-mini",
    "--pair",
    "pair2",
  ]);
  assert.equal(parsed.dryRun, true);
  assert.equal(parsed.skipExisting, true);
  assert.equal(parsed.provider, "openai");
  assert.equal(parsed.model, "gpt-4o-mini");
  assert.equal(parsed.pair, "pair2");
});

test("resolveProviderConfig auto-detects provider from terminal env vars", () => {
  const keys = [
    "LLM_PROVIDER",
    "GEMINI_API_KEY",
    "GOOGLE_API_KEY",
    "OPENAI_API_KEY",
    "GROQ_API_KEY",
    "OPENROUTER_API_KEY",
    "OLLAMA_MODEL",
    "OLLAMA_HOST",
  ];
  const saved = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
  try {
    for (const k of keys) delete process.env[k];

    process.env.OPENAI_API_KEY = "sk-test-123";
    assert.equal(resolveProviderConfig().provider, "openai");

    delete process.env.OPENAI_API_KEY;
    process.env.GROQ_API_KEY = "gsk-test-123";
    assert.equal(resolveProviderConfig().provider, "groq");

    delete process.env.GROQ_API_KEY;
    process.env.GEMINI_API_KEY = "AIza-test-123";
    assert.equal(resolveProviderConfig().provider, "gemini");
  } finally {
    for (const k of keys) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  }
});

test("dry-run pipeline validates all 6 pair-strategy runs", async () => {
  const res = await runPipeline(["--dry-run"]);
  assert.equal(res.dryRun, true);
  assert.equal(res.count, 6);
});

test("evaluateOutputs generates comparison_summary.md and evaluation_summary.json", () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "genai-eval-test-"));
  try {
    fs.mkdirSync(path.join(tmpRoot, "data", "gold_labels"), { recursive: true });
    fs.mkdirSync(path.join(tmpRoot, "outputs"), { recursive: true });

    for (const pairId of PAIRS) {
      fs.copyFileSync(
        path.join(ROOT, "data", "gold_labels", `${pairId}.json`),
        path.join(tmpRoot, "data", "gold_labels", `${pairId}.json`)
      );
      for (const strategy of STRATEGIES) {
        const gold = JSON.parse(
          fs.readFileSync(path.join(ROOT, "data", "gold_labels", `${pairId}.json`), "utf8")
        );
        const predictedType =
          pairId === "pair1" && strategy.id === "strategy1_zeroshot"
            ? "contradictory_results"
            : gold.conflict_type;
        fs.writeFileSync(
          path.join(tmpRoot, "outputs", `${pairId}_${strategy.id}.json`),
          JSON.stringify({
            pair_id: pairId,
            strategy: strategy.id,
            provider: "mock",
            model: "mock-model",
            conflicting_claim: gold.conflicting_claim,
            conflict_type: predictedType,
            explanation: "Test explanation.",
          }),
          "utf8"
        );
      }
    }

    fs.writeFileSync(
      path.join(tmpRoot, "data", "manual_scores.json"),
      JSON.stringify({
        pair1: { strategy1_zeroshot: { claim_correct: "Yes", explanation_quality: 3 } },
      }),
      "utf8"
    );

    const { summaryMdPath, summaryJsonPath, summaryPayload } = evaluateOutputs(tmpRoot);
    assert.equal(fs.existsSync(summaryMdPath), true);
    assert.equal(fs.existsSync(summaryJsonPath), true);
    assert.equal(summaryPayload.rows.length, 6);
    assert.equal(summaryPayload.strategy_metrics.strategy1_zeroshot.typeMatches, 2);
    assert.equal(summaryPayload.strategy_metrics.strategy2_structured.typeMatches, 3);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

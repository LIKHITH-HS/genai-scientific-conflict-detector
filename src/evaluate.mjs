import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { PAIRS, ROOT, STRATEGIES } from "./lib/config.mjs";

function escapeMdCell(value) {
  return String(value ?? "")
    .replace(/\|/g, "\\|")
    .replace(/\r?\n/g, " ")
    .trim();
}

/**
 * Evaluate generated output JSONs in outputs/ against data/gold_labels/.
 * Writes outputs/comparison_summary.md and outputs/evaluation_summary.json.
 * @param {string} [rootDir]
 */
export function evaluateOutputs(rootDir = ROOT) {
  const outputsDir = path.join(rootDir, "outputs");
  const goldDir = path.join(rootDir, "data", "gold_labels");
  const manualPath = path.join(rootDir, "data", "manual_scores.json");

  if (!fs.existsSync(outputsDir)) {
    throw new Error(`Outputs directory does not exist: ${outputsDir}. Run "npm run run" first.`);
  }

  const manualScores = fs.existsSync(manualPath)
    ? JSON.parse(fs.readFileSync(manualPath, "utf8"))
    : {};

  const rows = [];
  const missing = [];

  for (const pairId of PAIRS) {
    const gold = JSON.parse(fs.readFileSync(path.join(goldDir, `${pairId}.json`), "utf8"));
    for (const strategy of STRATEGIES) {
      const outPath = path.join(outputsDir, `${pairId}_${strategy.id}.json`);
      if (!fs.existsSync(outPath)) {
        missing.push(path.relative(rootDir, outPath));
        continue;
      }
      const pred = JSON.parse(fs.readFileSync(outPath, "utf8"));
      const manual = manualScores?.[pairId]?.[strategy.id] || {};
      rows.push({
        pair: pairId,
        strategy: strategy.id,
        strategyLabel: strategy.label,
        provider: pred.provider || "unknown",
        model: pred.model || "unknown",
        goldType: gold.conflict_type,
        modelType: pred.conflict_type,
        typeMatch: pred.conflict_type === gold.conflict_type,
        goldClaim: gold.conflicting_claim,
        modelClaim: pred.conflicting_claim,
        claimCorrect: manual.claim_correct ?? "TBD",
        explanationQuality: manual.explanation_quality ?? "TBD",
        goldExplanation: gold.explanation,
        modelExplanation: pred.explanation,
      });
    }
  }

  if (rows.length === 0) {
    throw new Error(
      "No model output files found in outputs/. Run `node src/run_prompts.mjs` with a configured LLM provider first."
    );
  }

  const byStrategy = {};
  for (const r of rows) {
    if (!byStrategy[r.strategy]) {
      byStrategy[r.strategy] = { total: 0, typeMatches: 0 };
    }
    byStrategy[r.strategy].total += 1;
    if (r.typeMatch) byStrategy[r.strategy].typeMatches += 1;
  }

  const mdLines = [
    "# Assignment 1 - Model Output Summary",
    "",
    "| Pair | Strategy | Gold Type | Model Type | Type Match | Claim Correct | Explanation (1-5) | Model Claim | Model Explanation |",
    "| :--- | :--- | :--- | :--- | :---: | :---: | :---: | :--- | :--- |",
  ];

  for (const r of rows) {
    mdLines.push(
      `| ${r.pair} | ${r.strategyLabel} | \`${r.goldType}\` | \`${r.modelType}\` | ${
        r.typeMatch ? "Yes" : "No"
      } | ${escapeMdCell(r.claimCorrect)} | ${escapeMdCell(r.explanationQuality)} | ${escapeMdCell(
        r.modelClaim
      )} | ${escapeMdCell(r.modelExplanation)} |`
    );
  }

  mdLines.push("", "## Strategy Accuracy", "");
  for (const [strategyId, stats] of Object.entries(byStrategy)) {
    const pct = ((stats.typeMatches / stats.total) * 100).toFixed(1);
    mdLines.push(`- **${strategyId}:** ${stats.typeMatches}/${stats.total} conflict_type matches (${pct}%)`);
  }

  const summaryMdPath = path.join(outputsDir, "comparison_summary.md");
  fs.writeFileSync(summaryMdPath, mdLines.join("\n") + "\n", "utf8");

  const summaryJsonPath = path.join(outputsDir, "evaluation_summary.json");
  const summaryPayload = {
    generated_at: new Date().toISOString(),
    missing_outputs: missing,
    strategy_metrics: byStrategy,
    rows,
  };
  fs.writeFileSync(summaryJsonPath, JSON.stringify(summaryPayload, null, 2) + "\n", "utf8");

  return { summaryMdPath, summaryJsonPath, summaryPayload };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const { summaryMdPath, summaryJsonPath, summaryPayload } = evaluateOutputs();
    console.log(`Evaluated ${summaryPayload.rows.length} predictions.`);
    for (const [strategyId, stats] of Object.entries(summaryPayload.strategy_metrics)) {
      console.log(`  ${strategyId}: ${stats.typeMatches}/${stats.total} type matches`);
    }
    if (summaryPayload.missing_outputs.length > 0) {
      console.warn(`Missing outputs: ${summaryPayload.missing_outputs.join(", ")}`);
    }
    console.log(`Wrote ${path.relative(ROOT, summaryMdPath)} and ${path.relative(ROOT, summaryJsonPath)}`);
  } catch (err) {
    console.error("Evaluation error:", err.message);
    process.exit(1);
  }
}

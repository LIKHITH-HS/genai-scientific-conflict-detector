import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  ALLOWED_TYPES,
  PAIRS,
  ROOT,
  STRATEGIES,
  loadDotEnv,
  parseCliArgs,
} from "./lib/config.mjs";
import { callLlm, parseModelJson, resolveProviderConfig } from "./lib/llm.mjs";
import { evaluateOutputs } from "./evaluate.mjs";

function printHelp() {
  console.log(`Usage: node src/run_prompts.mjs [options]

Options:
  --dry-run             Validate inputs, prompts, and gold labels without calling an LLM
  --skip-existing       Skip combinations whose output JSON already exists in outputs/
  --provider <name>     Override provider (gemini | openai | groq | openrouter | ollama)
  --model <name>        Override model name for the selected provider
  --pair <id>           Run only a single pair (pair1 | pair2 | pair3)
  --strategy <id>       Run only a single strategy (strategy1_zeroshot | strategy2_structured)
  -h, --help            Show this help message`);
}

export async function runPipeline(argv = process.argv.slice(2), rootDir = ROOT) {
  loadDotEnv(path.join(rootDir, ".env"));
  const args = parseCliArgs(argv);

  if (args.help) {
    printHelp();
    return { dryRun: true, count: 0 };
  }

  const selectedPairs = args.pair ? PAIRS.filter((p) => p === args.pair) : PAIRS;
  const selectedStrategies = args.strategy
    ? STRATEGIES.filter((s) => s.id === args.strategy)
    : STRATEGIES;

  if (selectedPairs.length === 0) {
    throw new Error(`Unknown --pair "${args.pair}". Expected one of: ${PAIRS.join(", ")}`);
  }
  if (selectedStrategies.length === 0) {
    throw new Error(
      `Unknown --strategy "${args.strategy}". Expected one of: ${STRATEGIES.map((s) => s.id).join(
        ", "
      )}`
    );
  }

  const outputsDir = path.join(rootDir, "outputs");
  if (!args.dryRun) {
    fs.mkdirSync(outputsDir, { recursive: true });
    resolveProviderConfig({ provider: args.provider, model: args.model });
  }

  let verifiedCount = 0;

  for (const pairId of selectedPairs) {
    const inputPath = path.join(rootDir, "data", "inputs", `${pairId}.txt`);
    const goldPath = path.join(rootDir, "data", "gold_labels", `${pairId}.json`);
    const paperTexts = fs.readFileSync(inputPath, "utf8").trim();
    const gold = JSON.parse(fs.readFileSync(goldPath, "utf8"));

    if (!ALLOWED_TYPES.has(gold.conflict_type)) {
      throw new Error(`Invalid gold conflict_type in ${goldPath}: ${gold.conflict_type}`);
    }

    for (const strategy of selectedStrategies) {
      const templatePath = path.join(rootDir, "prompts", strategy.file);
      const template = fs.readFileSync(templatePath, "utf8");
      if (!template.includes("{paper_texts}")) {
        throw new Error(`Prompt template ${templatePath} is missing {paper_texts} placeholder.`);
      }
      const prompt = template.replace("{paper_texts}", paperTexts);
      verifiedCount += 1;

      if (args.dryRun) {
        console.log(
          `[DRY-RUN] Verified ${pairId} + ${strategy.id} (prompt length: ${prompt.length} chars, gold type: ${gold.conflict_type})`
        );
        continue;
      }

      const outFile = path.join(outputsDir, `${pairId}_${strategy.id}.json`);
      if (args.skipExisting && fs.existsSync(outFile)) {
        console.log(`[SKIP] ${path.relative(rootDir, outFile)} already exists.`);
        continue;
      }

      console.log(`Running ${pairId} with ${strategy.id}...`);
      const { rawText, provider, model } = await callLlm(prompt, {
        provider: args.provider,
        model: args.model,
      });
      const result = parseModelJson(rawText);

      const payload = {
        pair_id: pairId,
        strategy: strategy.id,
        provider,
        model,
        timestamp: new Date().toISOString(),
        gold_conflict_type: gold.conflict_type,
        type_match: result.conflict_type === gold.conflict_type,
        ...result,
      };
      fs.writeFileSync(outFile, JSON.stringify(payload, null, 2) + "\n", "utf8");
      console.log(`Saved ${path.relative(rootDir, outFile)} (type: ${result.conflict_type})`);
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }

  if (args.dryRun) {
    console.log(`Dry-run validation passed for ${verifiedCount} pair/strategy combinations.`);
    return { dryRun: true, count: verifiedCount };
  }

  const { summaryMdPath } = evaluateOutputs(rootDir);
  console.log(`Wrote comparison summary to ${path.relative(rootDir, summaryMdPath)}`);
  return { dryRun: false, count: verifiedCount };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runPipeline().catch((err) => {
    console.error("Error:", err.message);
    process.exit(1);
  });
}

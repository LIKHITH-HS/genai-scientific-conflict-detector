import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const ROOT = path.resolve(__dirname, "..", "..");

export const ALLOWED_TYPES = new Set([
  "contradictory_results",
  "methodological_disagreement",
  "replication_failure",
  "definition_scope_mismatch",
  "effect_size_disagreement",
  "outdated_information",
]);

export const PAIRS = ["pair1", "pair2", "pair3"];

export const STRATEGIES = [
  { id: "strategy1_zeroshot", label: "Strategy 1 (Zero-Shot)", file: "strategy1_zeroshot.txt" },
  { id: "strategy2_structured", label: "Strategy 2 (Structured)", file: "strategy2_structured.txt" },
];

export function isRealValue(val) {
  return Boolean(val && val.trim() && !/^your_.*_here$/i.test(val.trim()));
}

/**
 * Load key=value pairs from a .env file into process.env without overriding existing env vars.
 * Ignores placeholder values like "your_gemini_api_key_here".
 * @param {string} envPath
 */
export function loadDotEnv(envPath = path.join(ROOT, ".env")) {
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (!process.env[key] && isRealValue(val)) {
      process.env[key] = val;
    }
  }
}

/**
 * Parse CLI flags like --dry-run, --provider=gemini, or --provider gemini.
 * @param {string[]} argv
 */
export function parseCliArgs(argv) {
  const args = { dryRun: false, skipExisting: false, help: false };
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === "--dry-run") {
      args.dryRun = true;
    } else if (token === "--skip-existing") {
      args.skipExisting = true;
    } else if (token === "--help" || token === "-h") {
      args.help = true;
    } else if (token.startsWith("--")) {
      const eqIdx = token.indexOf("=");
      if (eqIdx !== -1) {
        const key = token.slice(2, eqIdx);
        args[key] = token.slice(eqIdx + 1);
      } else {
        const key = token.slice(2);
        const next = argv[i + 1];
        if (next && !next.startsWith("-")) {
          args[key] = next;
          i += 1;
        } else {
          args[key] = true;
        }
      }
    }
  }
  return args;
}

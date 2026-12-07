import { ALLOWED_TYPES, isRealValue } from "./config.mjs";

const REQUEST_TIMEOUT_MS = 120_000;
const MAX_RETRIES = 5;
const MAX_RETRY_DELAY_MS = 20_000;

/**
 * Extract and validate the expected 3-key JSON object from an LLM response.
 * @param {string} rawText
 * @returns {{ conflicting_claim: string, conflict_type: string, explanation: string }}
 */
export function parseModelJson(rawText) {
  if (typeof rawText !== "string" || !rawText.trim()) {
    throw new Error("Model returned an empty response.");
  }

  let cleaned = rawText.trim();
  const fenceMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch) {
    cleaned = fenceMatch[1].trim();
  } else {
    const firstBrace = cleaned.indexOf("{");
    const lastBrace = cleaned.lastIndexOf("}");
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      cleaned = cleaned.slice(firstBrace, lastBrace + 1);
    }
  }

  const parsed = JSON.parse(cleaned);
  for (const key of ["conflicting_claim", "conflict_type", "explanation"]) {
    if (typeof parsed[key] !== "string" || !parsed[key].trim()) {
      throw new Error(`Missing or empty string field: "${key}"`);
    }
    parsed[key] = parsed[key].trim();
  }

  parsed.conflict_type = parsed.conflict_type.toLowerCase();
  if (!ALLOWED_TYPES.has(parsed.conflict_type)) {
    throw new Error(
      `Invalid conflict_type "${parsed.conflict_type}". Expected one of: ${[
        ...ALLOWED_TYPES,
      ].join(", ")}`
    );
  }

  return {
    conflicting_claim: parsed.conflicting_claim,
    conflict_type: parsed.conflict_type,
    explanation: parsed.explanation,
  };
}

/**
 * Execute an HTTP fetch with retry on transient 429/5xx errors.
 * @param {string} url
 * @param {RequestInit} init
 * @param {string} providerLabel
 */
async function fetchJsonWithRetry(url, init, providerLabel) {
  let lastErr;
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
    let retryAfterMs = 0;
    try {
      const res = await fetch(url, {
        ...init,
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      const text = await res.text();
      let data;
      try {
        data = JSON.parse(text);
      } catch {
        data = { raw: text };
      }

      if (res.ok) return data;

      const retryable = res.status === 429 || res.status >= 500;
      const err = new Error(`${providerLabel} API error (${res.status}): ${JSON.stringify(data)}`);
      err.nonRetryable = !retryable;
      const retryAfterHeader = res.headers.get("retry-after");
      if (retryAfterHeader && /^\d+$/.test(retryAfterHeader.trim())) {
        retryAfterMs = Number(retryAfterHeader.trim()) * 1000;
      }
      throw err;
    } catch (err) {
      lastErr = err;
      if (err?.nonRetryable || attempt === MAX_RETRIES) throw lastErr;
    }
    const baseDelay = Math.min(MAX_RETRY_DELAY_MS, 2000 * 2 ** attempt);
    const delayMs = Math.max(retryAfterMs, baseDelay + Math.floor(Math.random() * 500));
    console.warn(
      `${providerLabel} request failed (${lastErr.message}). Retrying in ${(delayMs / 1000).toFixed(1)}s (${attempt + 1}/${MAX_RETRIES})...`
    );
    await new Promise((resolve) => setTimeout(resolve, delayMs));
  }
  throw lastErr;
}

/**
 * Resolve active provider and model from explicit options or environment variables.
 * Automatically detects provider when a terminal API key env var is set without LLM_PROVIDER.
 * @param {{ provider?: string, model?: string }} [options]
 */
export function resolveProviderConfig(options = {}) {
  let provider = (options.provider || process.env.LLM_PROVIDER || "").toLowerCase().trim();

  if (!provider) {
    if (isRealValue(process.env.GEMINI_API_KEY) || isRealValue(process.env.GOOGLE_API_KEY)) {
      provider = "gemini";
    } else if (isRealValue(process.env.OPENAI_API_KEY)) {
      provider = "openai";
    } else if (isRealValue(process.env.GROQ_API_KEY)) {
      provider = "groq";
    } else if (isRealValue(process.env.OPENROUTER_API_KEY)) {
      provider = "openrouter";
    } else if (isRealValue(process.env.OLLAMA_MODEL) || isRealValue(process.env.OLLAMA_HOST)) {
      provider = "ollama";
    } else {
      provider = "gemini";
    }
  }

  if (provider === "gemini") {
    return { provider, model: options.model || process.env.GEMINI_MODEL || "gemini-3.5-flash-lite" };
  }
  if (provider === "openai") {
    return {
      provider,
      model: options.model || process.env.OPENAI_MODEL || "gpt-4o-mini",
      baseUrl: (process.env.OPENAI_BASE_URL || "https://api.openai.com/v1").replace(/\/+$/, ""),
      apiKey: process.env.OPENAI_API_KEY,
    };
  }
  if (provider === "groq") {
    return {
      provider,
      model: options.model || process.env.GROQ_MODEL || process.env.OPENAI_MODEL || "llama-3.3-70b-versatile",
      baseUrl: "https://api.groq.com/openai/v1",
      apiKey: process.env.GROQ_API_KEY || process.env.OPENAI_API_KEY,
    };
  }
  if (provider === "openrouter") {
    return {
      provider,
      model: options.model || process.env.OPENROUTER_MODEL || process.env.OPENAI_MODEL || "openai/gpt-4o-mini",
      baseUrl: "https://openrouter.ai/api/v1",
      apiKey: process.env.OPENROUTER_API_KEY || process.env.OPENAI_API_KEY,
    };
  }
  if (provider === "ollama") {
    return { provider, model: options.model || process.env.OLLAMA_MODEL || "llama3.1" };
  }
  throw new Error(
    `Unsupported LLM_PROVIDER "${provider}". Choose gemini, openai, groq, openrouter, or ollama.`
  );
}

/**
 * Call the configured LLM provider and return raw text output along with provider/model metadata.
 * @param {string} promptText
 * @param {{ provider?: string, model?: string }} [options]
 * @returns {Promise<{ rawText: string, provider: string, model: string }>}
 */
export async function callLlm(promptText, options = {}) {
  const config = resolveProviderConfig(options);
  const { provider, model } = config;

  if (provider === "gemini") {
    const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
    if (!isRealValue(apiKey)) {
      throw new Error("Set GEMINI_API_KEY in your terminal or .env file.");
    }
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent?key=${encodeURIComponent(apiKey)}`;

    const data = await fetchJsonWithRetry(
      url,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: promptText }] }],
          generationConfig: {
            temperature: 0.2,
            responseMimeType: "application/json",
          },
        }),
      },
      "Gemini"
    );
    const rawText = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") ?? "";
    if (!rawText) throw new Error(`Empty Gemini response: ${JSON.stringify(data)}`);
    return { rawText, provider, model };
  }

  if (provider === "openai" || provider === "groq" || provider === "openrouter") {
    if (!isRealValue(config.apiKey)) {
      throw new Error(`API key is not set for provider "${provider}".`);
    }

    const data = await fetchJsonWithRetry(
      `${config.baseUrl}/chat/completions`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${config.apiKey}`,
        },
        body: JSON.stringify({
          model,
          temperature: 0.2,
          response_format: { type: "json_object" },
          messages: [{ role: "user", content: promptText }],
        }),
      },
      provider.toUpperCase()
    );
    const rawText = data?.choices?.[0]?.message?.content ?? "";
    if (!rawText) throw new Error(`Empty ${provider} response: ${JSON.stringify(data)}`);
    return { rawText, provider, model };
  }

  if (provider === "ollama") {
    const host = (process.env.OLLAMA_HOST || "http://127.0.0.1:11434").replace(/\/+$/, "");
    const data = await fetchJsonWithRetry(
      `${host}/api/chat`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model,
          stream: false,
          format: "json",
          options: { temperature: 0.2 },
          messages: [{ role: "user", content: promptText }],
        }),
      },
      "Ollama"
    );
    const rawText = data?.message?.content ?? "";
    if (!rawText) throw new Error(`Empty Ollama response: ${JSON.stringify(data)}`);
    return { rawText, provider, model };
  }

  throw new Error(`Unsupported LLM_PROVIDER "${provider}".`);
}

import { buildInstructions } from "./modes.js";
import { searchPmc } from "./pmc.js";
import { styleInstructions } from "./styles.js";

const OPENAI_RESPONSES_URL = "https://api.openai.com/v1/responses";
const ABLITERATION_RESPONSES_URL = "https://api.abliteration.ai/v1/responses";
const MAX_TOOL_ROUNDS = 4;

// Both providers expose the OpenAI Responses API. Reasoning is kept low because replies are spoken live.
const models = {
  "gpt-6.3-astra": { url: OPENAI_RESPONSES_URL, keyName: "OPENAI_API_KEY", effort: "low" },
  "abliterated-model-large-flash": { url: ABLITERATION_RESPONSES_URL, keyName: "ABLITERATION_API_KEY", effort: "none" },
  "abliterated-model": { url: ABLITERATION_RESPONSES_URL, keyName: "ABLITERATION_API_KEY", effort: "none" }
};

export const defaultModel = "gpt-6.3-astra";

export function listModels() {
  return Object.entries(models).map(([id, { keyName }]) => ({ id, available: Boolean(process.env[keyName]), keyName }));
}

export function modelError(model) {
  if (typeof model !== "string" || !Object.hasOwn(models, model)) return "Invalid model";
  const { keyName } = models[model];
  return process.env[keyName] ? null : `${model} needs ${keyName} in the server environment`;
}

const tools = [{
  type: "function",
  name: "search_web",
  description: "Search the public web for current, recent, changing, niche, or explicitly requested information. Use this before answering questions whose answer may have changed or needs online verification.",
  parameters: {
    type: "object",
    properties: {
      query: {
        type: "string",
        description: "A concise, standalone web search query containing all context needed to answer the user's question."
      }
    },
    required: ["query"],
    additionalProperties: false
  }
}, {
  type: "function",
  name: "search_pmc",
  description: "Search the user's private PMC data for tasks, folders/lists, daily to-dos, calendar events, and alerts. You MUST use this whenever the user mentions PMC or asks about their tasks, to-dos, calendar, schedule, events, reminders, or alerts. Use YYYY-MM-DD bounds for date-specific requests. Task dates are expiration_date, daily to-do dates are tdate, calendar dates are start_date/end_date, and alert schedules are cron_string values.",
  parameters: {
    type: "object",
    properties: {
      query: { type: "string", description: "Specific words or names to find. Use an empty string for broad or date-based requests." },
      categories: { type: "array", items: { type: "string", enum: ["all", "folders", "tasks", "calendar", "alerts"] }, description: "PMC collections relevant to the request." },
      start_date: { type: "string", description: "Inclusive YYYY-MM-DD lower bound, or an empty string." },
      end_date: { type: "string", description: "Inclusive YYYY-MM-DD upper bound, or an empty string." },
      include_done: { type: "boolean", description: "Whether completed tasks should be included." }
    },
    required: ["query", "categories", "start_date", "end_date", "include_done"],
    additionalProperties: false
  }
}];

async function createResponse(url, apiKey, payload, signal) {
  const response = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal
  });
  const body = await response.json().catch(() => null);
  if (!response.ok || !body) {
    throw new Error(`${payload.model} request failed with status ${response.status}: ${JSON.stringify(body?.error ?? body)}`);
  }
  return body;
}

function responseText(response) {
  return (response.output || [])
    .filter((item) => item?.type === "message")
    .flatMap((item) => item.content || [])
    .map((content) => (content?.type === "output_text" ? content.text : content?.type === "refusal" ? content.refusal : ""))
    .filter((text) => typeof text === "string" && text.trim())
    .map((text) => text.trim())
    .join("\n");
}

async function runWebSearch({ query }, signal) {
  if (typeof query !== "string" || !query.trim() || query.length > 1000) throw new Error("Invalid search query");
  const currentDate = new Date().toISOString().slice(0, 10);
  const body = await createResponse(OPENAI_RESPONSES_URL, process.env.OPENAI_API_KEY, {
    model: process.env.OPENAI_SEARCH_MODEL || "gpt-5.4-mini",
    instructions: `Today is ${currentDate}. You are the live research worker for a voice assistant. Always search the web for this request and treat fresh sources as authoritative over pretrained knowledge. Return concise factual findings that directly answer the query. Prioritize official company investor-relations pages, exchange data, regulatory filings, and reputable current reporting. For stocks or other traded securities, resolve the exact issuer, exchange, and ticker first, accounting for recent IPOs and name or ticker changes. Then report the latest available regular-session or extended-hours price with its currency, date, time or market-session label, and whether it is live, delayed, or the latest close when the source establishes that. Never conclude that a company is private from memory; verify its present listing status online. If an exact quote cannot be verified, report the verified ticker and listing status plus what specifically remains unavailable. Do not address the end user or add conversational filler.`,
    input: `Research this request as of ${currentDate}: ${query.trim()}`,
    tools: [{ type: "web_search", search_context_size: "high" }],
    tool_choice: { type: "web_search" },
    include: ["web_search_call.action.sources"],
    max_tool_calls: 3,
    max_output_tokens: 1200
  }, signal);
  const findings = responseText(body);
  if (!findings) throw new Error("Web search returned no answer");
  return { findings };
}

async function runPmcSearch({ query = "", categories = ["all"], start_date: startDate = "", end_date: endDate = "", include_done: includeDone = false }) {
  const validDate = (value) => value === "" || (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value));
  const validCategories = new Set(["all", "folders", "tasks", "calendar", "alerts"]);
  if (typeof query !== "string" || query.length > 500 || !Array.isArray(categories) || categories.length > 5 || categories.some((category) => !validCategories.has(category)) || !validDate(startDate) || !validDate(endDate) || typeof includeDone !== "boolean") {
    throw new Error("Invalid PMC search");
  }
  return searchPmc({ query, categories, startDate, endDate, includeDone });
}

async function runTool(call, signal) {
  try {
    const args = JSON.parse(call.arguments || "{}");
    if (call.name === "search_web") return { ok: true, ...await runWebSearch(args, signal) };
    if (call.name === "search_pmc") return { ok: true, ...await runPmcSearch(args) };
    throw new Error("Unknown tool");
  } catch (error) {
    signal.throwIfAborted();
    console.error(`${call.name} error`, error.message);
    // Provider error details stay in the server log.
    return { ok: false, error: call.name === "search_pmc" ? "PMC lookup failed" : "Web search failed" };
  }
}

export async function generateReply({ model, mode, style, history, signal }) {
  const { url, keyName, effort } = models[model];
  const input = history.map(({ role, content }) => ({ role, content }));
  const instructions = `${buildInstructions(mode)}\n\nToday is ${new Date().toISOString().slice(0, 10)}. Use this exact date when resolving relative dates such as today, tomorrow, or this week for PMC searches.${styleInstructions(style)}`;

  for (let round = 0; round <= MAX_TOOL_ROUNDS; round += 1) {
    const response = await createResponse(url, process.env[keyName], {
      model,
      instructions,
      input,
      tools,
      tool_choice: round < MAX_TOOL_ROUNDS ? "auto" : "none",
      reasoning: { effort },
      include: ["reasoning.encrypted_content"],
      max_output_tokens: 4000,
      store: false
    }, signal);
    const calls = (response.output || []).filter((item) => item?.type === "function_call");
    if (!calls.length) {
      const text = responseText(response);
      if (!text) throw new Error(`${model} returned no text (status: ${response.status})`);
      return text;
    }
    // Reasoning items must be sent back together with the tool results.
    input.push(...response.output);
    const outputs = await Promise.all(calls.map((call) => runTool(call, signal)));
    calls.forEach((call, index) => input.push({ type: "function_call_output", call_id: call.call_id, output: JSON.stringify(outputs[index]) }));
  }
  throw new Error(`${model} kept calling tools without answering`);
}

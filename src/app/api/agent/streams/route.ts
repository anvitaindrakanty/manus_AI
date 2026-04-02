import { LLM } from "@/lib/llm/LLM";
import { createMemoryAgent } from "@/lib/memo/MemoryAgent";
import { readChatHistoryTool, writeToChatHistoryTool } from "@/lib/tools/chathistoryTools";
import {
  addTodoTool,
  deleteTodoTool,
  listTodosTool,
  updateTodoStatusTool,
} from "@/lib/deepAgent/todoTools";
import { write_file } from "@/lib/deepAgent/fsTools";

type GeoResult = {
  latitude: number;
  longitude: number;
  name: string;
  admin1?: string;
  country?: string;
  timezone?: string;
};

type OpenMeteoGeocodingResponse = {
  results?: GeoResult[];
};

type OpenMeteoForecastResponse = {
  current?: {
    temperature_2m?: number;
    apparent_temperature?: number;
    relative_humidity_2m?: number;
    wind_speed_10m?: number;
    weather_code?: number;
  };
  daily?: {
    temperature_2m_max?: number[];
    temperature_2m_min?: number[];
    precipitation_probability_max?: number[];
  };
};

type SubAgentState = {
  sub_agent_name: string;
  content?: string;
  loading: boolean;
};

const SUBAGENT_DEFINITIONS: Array<{ name: string; prompt: string }> = [
  {
    name: "Research Agent",
    prompt:
      "You are the Research Agent. Extract key facts, concepts, and context needed to answer the question accurately.",
  },
  {
    name: "Planner Agent",
    prompt:
      "You are the Planner Agent. Break the user's request into the most practical steps or structure needed for a strong answer.",
  },
  {
    name: "Writer Agent",
    prompt:
      "You are the Writer Agent. Draft a concise, user-friendly answer based only on the request.",
  },
  {
    name: "Critic Agent",
    prompt:
      "You are the Critic Agent. Identify missing details, ambiguities, risks, or potential mistakes in the draft direction.",
  },
  {
    name: "Verifier Agent",
    prompt:
      "You are the Verifier Agent. Check internal consistency and highlight what should be double-checked before finalizing.",
  },
];
const QUANT_SUBAGENT_DEFINITIONS: Array<{ name: string; prompt: string }> = [
  {
    name: "Given Extractor",
    prompt:
      "You are the Given Extractor. Extract all known values, units, and what must be found.",
  },
  {
    name: "Formula Selector",
    prompt:
      "You are the Formula Selector. Choose the correct physics/math equations and state why they apply.",
  },
  {
    name: "Solver Agent",
    prompt:
      "You are the Solver Agent. Perform the calculation step by step with substitutions.",
  },
  {
    name: "Unit Checker",
    prompt:
      "You are the Unit Checker. Verify unit consistency and sanity-check magnitude/sign.",
  },
  {
    name: "Answer Formatter",
    prompt:
      "You are the Answer Formatter. Prepare a concise, clear final solution summary for the user.",
  },
];

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function splitForStreaming(text: string): string[] {
  // Small chunks make the typing effect visible even for large model chunks.
  if (!text) return [];
  const tokens = text.match(/(\s+|[^\s]+)/g) ?? [];
  const chunks: string[] = [];
  for (const token of tokens) {
    if (/^\s+$/.test(token)) {
      chunks.push(token);
      continue;
    }
    if (token.length <= 4) {
      chunks.push(token);
      continue;
    }
    for (let i = 0; i < token.length; i += 3) {
      chunks.push(token.slice(i, i + 3));
    }
  }
  return chunks;
}

async function streamTextGradually(
  controller: ReadableStreamDefaultController<Uint8Array>,
  sse: (event: string, data: unknown) => Uint8Array,
  fullText: string
) {
  const chunks = splitForStreaming(fullText);
  for (const chunk of chunks) {
    controller.enqueue(sse("message", { message: chunk }));
    // Slightly slower delay around sentence boundaries for natural feel.
    const pause = /[.!?]\s*$/.test(chunk) ? 34 : 10;
    await sleep(pause);
  }
}

function coerceToText(value: unknown): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) {
    return value
      .map((item) => {
        if (typeof item === "string") return item;
        if (item && typeof item === "object" && "text" in item) {
          const text = (item as { text?: unknown }).text;
          return typeof text === "string" ? text : "";
        }
        return "";
      })
      .join("");
  }
  if (value == null) return "";
  return String(value);
}

function extractModelText(output: unknown): string {
  if (output && typeof output === "object" && "content" in output) {
    return coerceToText((output as { content?: unknown }).content).trim();
  }
  return coerceToText(output).trim();
}

function splitLeakedThinking(content: string): { thinking: string; answer: string } {
  const text = content.trim();
  if (!text) return { thinking: "", answer: "" };

  const paragraphs = text.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  if (paragraphs.length < 2) return { thinking: "", answer: text };

  const isMetaParagraph = (value: string) => {
    const lower = value.toLowerCase();
    return (
      lower.startsWith("okay, the user") ||
      lower.startsWith("let me think") ||
      lower.startsWith("hmm") ||
      lower.startsWith("first,") ||
      lower.startsWith("i should") ||
      lower.startsWith("i need to") ||
      lower.startsWith("i'll ") ||
      lower.includes("let me think") ||
      lower.includes("the user is asking") ||
      lower.includes("this seems like a good approach")
    );
  };

  let splitIndex = -1;
  for (let i = 0; i < paragraphs.length; i += 1) {
    if (!isMetaParagraph(paragraphs[i])) {
      splitIndex = i;
      break;
    }
  }

  if (splitIndex <= 0) return { thinking: "", answer: text };

  return {
    thinking: paragraphs.slice(0, splitIndex).join("\n\n"),
    answer: paragraphs.slice(splitIndex).join("\n\n"),
  };
}

async function emitChunkedEvent(
  controller: ReadableStreamDefaultController<Uint8Array>,
  sse: (event: string, data: unknown) => Uint8Array,
  event: "message" | "thinking",
  text: string
) {
  const chunks = splitForStreaming(text);
  for (const chunk of chunks) {
    controller.enqueue(sse(event, { [event]: chunk }));
    await sleep(event === "message" ? 8 : 6);
  }
}

async function runSpecialistSubAgents(
  message: string,
  threadContext: string,
  llm: { invoke: (input: unknown) => Promise<unknown> },
  onUpdate: (next: SubAgentState[]) => void,
  definitions: Array<{ name: string; prompt: string }> = SUBAGENT_DEFINITIONS,
  onStepCompleted?: (stepIndex: number, stepName: string) => Promise<void>
): Promise<SubAgentState[]> {
  const states: SubAgentState[] = [];
  onUpdate([]);

  for (const definition of definitions) {
    states.push({
      sub_agent_name: definition.name,
      content: "Running...",
      loading: true,
    });
    onUpdate(states.map((state) => ({ ...state })));

    const currentIndex = states.length - 1;
    try {
      const output = await llm.invoke([
        {
          role: "system",
          content: `${definition.prompt}\n\nUse prior thread context when relevant.\n\nTHREAD_CONTEXT:\n${threadContext || "No prior context."}`,
        },
        {
          role: "user",
          content: `User question:\n${message}\n\nReturn a focused output in 4-8 lines.`,
        },
      ]);
      const text = extractModelText(output);
      states[currentIndex] = {
        ...states[currentIndex],
        content: text || "No findings.",
        loading: false,
      };
    } catch {
      states[currentIndex] = {
        ...states[currentIndex],
        content: "Failed to run this subagent.",
        loading: false,
      };
    }

    onUpdate(states.map((state) => ({ ...state })));
    if (onStepCompleted) {
      await onStepCompleted(currentIndex, definition.name);
    }
  }

  return states.map((state) => ({ ...state }));
}

async function synthesizeFinalAnswer(
  message: string,
  threadContext: string,
  subAgents: SubAgentState[],
  llm: { invoke: (input: unknown) => Promise<unknown> },
  forceStepByStep = false,
  executionTasks: string[] = [],
  preferLongAnswer = true
): Promise<string> {
  const evidence = subAgents
    .map(
      (agent) =>
        `### ${agent.sub_agent_name}\n${(agent.content || "No findings").trim()}`
    )
    .join("\n\n");

  const output = await llm.invoke([
    {
      role: "system",
      content: forceStepByStep
        ? "You are the final response agent for quantitative questions. Use internal task outputs silently, then respond in a natural ChatGPT-like style. Give a clear derivation and final result, but do NOT present it as agent/task-by-task reporting. Avoid labels like 'Task 1', 'Given/Asked', or explicit pipeline narration unless the user explicitly asked for that format. Keep it conversational, accurate, and helpful. Start with a short warm acknowledgement and end with one short follow-up prompt."
        : preferLongAnswer
          ? "You are the final response agent. Use internal task/subagent outputs in the background, but respond like ChatGPT: natural, coherent, and user-focused. Do NOT answer by listing tasks one by one, and do NOT mention background agents/workflow. Give a detailed, practical answer in smooth prose with examples where useful. Use headings only if they genuinely improve readability. Start with a short supportive acknowledgement and end with one gentle follow-up prompt."
          : "You are the final response agent. Use internal task/subagent outputs silently and respond naturally in ChatGPT style. Do NOT mention tasks or agents. Start with a short supportive acknowledgement, provide a clear direct answer, and end with one gentle follow-up prompt.",
    },
    {
      role: "user",
      content: `THREAD_CONTEXT:\n${threadContext || "No prior context."}\n\nExecution tasks:\n${executionTasks.length > 0 ? executionTasks.map((t, i) => `${i + 1}. ${t}`).join("\n") : "No explicit task list."}\n\nUser question:\n${message}\n\nSpecialist outputs:\n${evidence}\n\nWrite the final answer now.`,
    },
  ]);

  return extractModelText(output) || "I could not generate a response right now.";
}

function isQuantitativeQuestion(message: string): boolean {
  const text = message.trim().toLowerCase();
  if (!text) return false;
  return QUANT_REASONING_REGEX.test(text);
}

async function verifyQuantitativeAnswer(
  message: string,
  draftAnswer: string,
  llm: { invoke: (input: unknown) => Promise<unknown> }
): Promise<string> {
  const output = await llm.invoke([
    {
      role: "system",
      content:
        "You are a strict quantitative verifier. Check arithmetic, formulas, units, and final numeric result. If the draft is correct, return it with minimal edits. If incorrect, return corrected step-by-step answer in the same concise format.",
    },
    {
      role: "user",
      content: `Question:\n${message}\n\nDraft answer:\n${draftAnswer}`,
    },
  ]);

  return extractModelText(output) || draftAnswer;
}

const WEATHER_INTENT_REGEX =
  /\b(weather|forecast|temperature|rain|snow|wind|humidity)\b/i;
const SIMPLE_CHITCHAT_REGEX =
  /^(hi|hello|hey|yo|how are you|how're you|how is it going|what's up|whats up|good morning|good afternoon|good evening|thanks|thank you|ok|okay|cool|nice)\b/i;
const TODO_KEYWORD_REGEX = /\b(todo|to-?do|task list|checklist|tasks)\b/i;
const TODO_ACTION_REGEX =
  /\b(generate|create|make|build|give|prepare|write|draft|plan|organize|need|want|again|update)\b/i;
const TODO_PROGRESS_REGEX =
  /\b(completed|complete|done|finished|pending|remaining|left)\b/i;
const QUANT_REASONING_REGEX =
  /\b(physics|force|velocity|acceleration|momentum|energy|power|work|newton|kinematics|circuit|voltage|current|resistance|frequency|wavelength|mass|gravity|projectile|equation|calculate|solve|algebra|trigonometry|derivative|integral)\b/i;
const URL_REGEX = /(https?:\/\/[^\s)]+)|(www\.[^\s)]+)/gi;
const SEARCH_INTENT_REGEX = /\b(search|look up|find online|web search|google)\b/i;
const ACTIVE_CONTEXT_CHAR_BUDGET = 8000;
const RECENT_THREAD_LINES = 18;
const TOPIC_SHIFT_CUES_REGEX =
  /\b(new topic|different topic|another topic|unrelated|switch topic|separate question|forget previous|ignore previous|ignore (the )?(earlier|previous|above)|start fresh|fresh start|without context)\b/i;
const HARD_RESET_CONTEXT_REGEX =
  /\b(ignore\b.*\bagent[-_\s]?\d+|ignore\b.*\bprevious\b|ignore\b.*\bearlier\b|start fresh|fresh start|from scratch|do not use previous context|don't use previous context)\b/i;
const SAVE_TO_FILE_INTENT_REGEX =
  /\b(store|save|write|put)\b[\s\S]*\b(file|sandbox|folder|path)\b/i;

const LOCATION_HINT_REGEX =
  /\b(?:in|at|for)\s+([a-zA-Z][a-zA-Z\s,.'-]{1,80})$/i;

function cleanLocation(raw: string): string {
  return raw
    .replace(/[?.!]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function extractLocationFromWeatherQuery(message: string): string | null {
  const lower = message.toLowerCase();
  if (!WEATHER_INTENT_REGEX.test(lower)) return null;

  const match = message.match(LOCATION_HINT_REGEX);
  if (!match?.[1]) return null;

  const location = cleanLocation(match[1]);
  return location.length >= 2 ? location : null;
}

function isSimpleChitChat(message: string): boolean {
  const text = message.trim().toLowerCase();
  if (!text) return false;
  if (text.split(/\s+/).length > 8) return false;
  return SIMPLE_CHITCHAT_REGEX.test(text);
}

function isTodoListRequest(message: string): boolean {
  const text = message.trim().toLowerCase();
  if (!text) return false;

  if (!TODO_KEYWORD_REGEX.test(text)) return false;
  if (/^(\s*)(todo|to-?do|task list|checklist|tasks)\b/i.test(text)) return true;
  return TODO_ACTION_REGEX.test(text);
}

function isTodoProgressRequest(message: string): boolean {
  const text = message.trim().toLowerCase();
  if (!text) return false;
  const hasTaskSignal = TODO_KEYWORD_REGEX.test(text) || /\b(these|those|other)\s+tasks?\b/i.test(text);
  return hasTaskSignal && TODO_PROGRESS_REGEX.test(text);
}

function extractTodoTitles(raw: string): string[] {
  const trimmed = raw.trim();
  if (!trimmed) return [];

  try {
    const parsed = JSON.parse(trimmed) as unknown;
    if (Array.isArray(parsed)) {
      return parsed
        .map((item) => (typeof item === "string" ? item.trim() : ""))
        .filter((title) => title.length > 0)
        .slice(0, 8);
    }
  } catch {
    // fall through to line parsing
  }

  return trimmed
    .split(/\n+/)
    .map((line) =>
      line
        .replace(/^\s*[-*]\s*/, "")
        .replace(/^\s*\d+[\).\s-]*/, "")
        .trim()
    )
    .filter((title) => title.length > 0)
    .slice(0, 8);
}

async function generateAndStoreTodos(
  message: string,
  threadContext: string,
  userId: string,
  llm: { invoke: (input: unknown) => Promise<unknown> }
): Promise<{ createdCount: number; duplicateCount: number; totalSuggested: number }> {
  const modelOutput = await llm.invoke([
    {
      role: "system",
      content:
        "Create a practical todo list for the user's request. Return ONLY a JSON array of short task titles (4-8 items). No markdown.",
    },
    {
      role: "user",
      content: `THREAD_CONTEXT:\n${threadContext || "No prior context."}\n\nUser request:\n${message}`,
    },
  ]);

  let titles = extractTodoTitles(extractModelText(modelOutput));
  if (titles.length === 0) {
    const context = message.replace(/\s+/g, " ").trim();
    titles = [
      `Understand scope for: ${context}`.slice(0, 90),
      "Break work into milestones",
      "Create first draft/output",
      "Review and refine results",
      "Finalize and deliver",
    ];
  }

  let existingTodos: StoredTodo[] = [];
  try {
    const existingRaw = await listTodosTool.invoke({ userId });
    existingTodos = JSON.parse(existingRaw) as StoredTodo[];
  } catch {
    existingTodos = [];
  }

  // Fresh set every time: clear previous todos for this user before adding the new list.
  for (const todo of existingTodos) {
    if (!todo?.id) continue;
    await deleteTodoTool.invoke({ userId, todoId: todo.id });
  }

  let createdCount = 0;
  let duplicateCount = 0;
  const seenInThisBatch = new Set<string>();
  for (const title of titles) {
    const normalized = title.toLowerCase();
    if (seenInThisBatch.has(normalized)) {
      duplicateCount += 1;
      continue;
    }
    await addTodoTool.invoke({ userId, title });
    seenInThisBatch.add(normalized);
    createdCount += 1;
  }

  return { createdCount, duplicateCount, totalSuggested: titles.length };
}

type StoredTodo = {
  id: string;
  title: string;
  done?: boolean;
  createdAt?: string;
  updatedAt?: string;
};

function safeParseJsonObject(value: string): Record<string, unknown> | null {
  try {
    const parsed = JSON.parse(value) as unknown;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return null;
  } catch {
    return null;
  }
}

async function applyTodoProgressUpdate(
  message: string,
  userId: string,
  llm: { invoke: (input: unknown) => Promise<unknown> }
): Promise<{ completed: number; keptPending: number; total: number }> {
  const existingRaw = await listTodosTool.invoke({ userId });
  const todos = JSON.parse(existingRaw) as StoredTodo[];
  if (!Array.isArray(todos) || todos.length === 0) {
    return { completed: 0, keptPending: 0, total: 0 };
  }

  const orderedTodos = [...todos].sort((a, b) => {
    const aTime = new Date(a.updatedAt || a.createdAt || 0).getTime();
    const bTime = new Date(b.updatedAt || b.createdAt || 0).getTime();
    return bTime - aTime;
  });

  const text = message.toLowerCase();
  const completedByPosition = new Set<string>();
  const pendingByPosition = new Set<string>();

  const firstTwoMatch =
    /\b(first\s+two|first\s+2)\b.*\b(completed|complete|done|finished)\b/i.test(text);
  if (firstTwoMatch) {
    if (orderedTodos[0]?.id) completedByPosition.add(orderedTodos[0].id);
    if (orderedTodos[1]?.id) completedByPosition.add(orderedTodos[1].id);
  }

  const thirdPendingMatch =
    /\b(3rd|third)\b.*\b(pending|left|remaining)\b/i.test(text) ||
    /\b(pending|left|remaining)\b.*\b(3rd|third)\b/i.test(text);
  if (thirdPendingMatch && orderedTodos[2]?.id) {
    pendingByPosition.add(orderedTodos[2].id);
  }

  const indexRules = Array.from(
    text.matchAll(/\b(\d+)(?:st|nd|rd|th)?\b[^.!\n]*(completed|complete|done|finished|pending|left|remaining)\b/gi)
  );
  for (const rule of indexRules) {
    const idx = Number(rule[1]) - 1;
    const statusWord = (rule[2] || "").toLowerCase();
    const todo = orderedTodos[idx];
    if (!todo?.id) continue;
    if (["completed", "complete", "done", "finished"].includes(statusWord)) {
      completedByPosition.add(todo.id);
      pendingByPosition.delete(todo.id);
    } else {
      pendingByPosition.add(todo.id);
      completedByPosition.delete(todo.id);
    }
  }

  const llmOutput = await llm.invoke([
    {
      role: "system",
      content:
        "You update todo statuses from a user message. Return ONLY JSON: {\"completeIds\": string[], \"pendingIds\": string[]}. Use ids from the provided todo list.",
    },
    {
      role: "user",
      content: `User update:\n${message}\n\nCurrent todos:\n${JSON.stringify(
        todos.map((todo) => ({ id: todo.id, title: todo.title })),
        null,
        2
      )}`,
    },
  ]);

  const parsed = safeParseJsonObject(extractModelText(llmOutput));
  let completeIds =
    parsed && Array.isArray(parsed.completeIds)
      ? parsed.completeIds.filter((id): id is string => typeof id === "string")
      : [];
  let pendingIds =
    parsed && Array.isArray(parsed.pendingIds)
      ? parsed.pendingIds.filter((id): id is string => typeof id === "string")
      : [];

  const hasGenericCompleted =
    /\b(completed|complete|done|finished)\b/i.test(message) &&
    /\b(these|those)\s+tasks?\b/i.test(message);
  const hasOtherPending = /\b(other|another)\s+(is\s+)?pending\b/i.test(message);

  if (hasGenericCompleted && completeIds.length === 0) {
    if (hasOtherPending) {
      const latestTodo = [...todos].sort((a, b) => {
        const aTime = new Date(a.updatedAt || a.createdAt || 0).getTime();
        const bTime = new Date(b.updatedAt || b.createdAt || 0).getTime();
        return bTime - aTime;
      })[0];
      pendingIds = latestTodo ? [latestTodo.id] : [];
      completeIds = todos
        .map((todo) => todo.id)
        .filter((id) => !pendingIds.includes(id));
    } else {
      completeIds = todos.map((todo) => todo.id);
    }
  }

  const uniqueComplete = Array.from(new Set(completeIds));
  const uniquePending = Array.from(new Set(pendingIds)).filter(
    (id) => !uniqueComplete.includes(id)
  );

  const finalCompleteIds = Array.from(
    new Set([...uniqueComplete, ...Array.from(completedByPosition)])
  );
  const finalPendingIds = Array.from(
    new Set([...uniquePending, ...Array.from(pendingByPosition)])
  ).filter((id) => !finalCompleteIds.includes(id));

  let completed = 0;
  for (const todoId of finalCompleteIds) {
    const result = await updateTodoStatusTool.invoke({ userId, todoId, done: true });
    const parsedResult = safeParseJsonObject(result);
    if (parsedResult?.ok === true) completed += 1;
  }

  for (const todoId of finalPendingIds) {
    await updateTodoStatusTool.invoke({ userId, todoId, done: false });
  }

  return {
    completed,
    keptPending: finalPendingIds.length,
    total: todos.length,
  };
}

async function initializeExecutionTasks(
  userId: string,
  taskTitles: string[]
): Promise<string[]> {
  let existingTodos: StoredTodo[] = [];
  try {
    const existingRaw = await listTodosTool.invoke({ userId });
    existingTodos = JSON.parse(existingRaw) as StoredTodo[];
  } catch {
    existingTodos = [];
  }

  for (const todo of existingTodos) {
    if (!todo?.id) continue;
    await deleteTodoTool.invoke({ userId, todoId: todo.id });
  }

  const ids: string[] = [];
  for (const title of taskTitles) {
    const raw = await addTodoTool.invoke({ userId, title });
    const parsed = safeParseJsonObject(raw);
    const id = typeof parsed?.id === "string" ? parsed.id : "";
    if (id) ids.push(id);
  }
  return ids;
}

async function generateExecutionTaskTitles(
  message: string,
  context: string,
  llm: { invoke: (input: unknown) => Promise<unknown> }
): Promise<string[]> {
  const output = await llm.invoke([
    {
      role: "system",
      content:
        "Generate an execution task list for solving the user's question. Return ONLY a JSON array with 4 to 6 concise task titles. No markdown.",
    },
    {
      role: "user",
      content: `Context:\n${context || "No prior context."}\n\nQuestion:\n${message}`,
    },
  ]);

  const raw = extractModelText(output);
  const parsed = (() => {
    try {
      return JSON.parse(raw) as unknown;
    } catch {
      return null;
    }
  })();

  if (Array.isArray(parsed)) {
    const titles = parsed
      .map((value) => (typeof value === "string" ? value.trim() : ""))
      .filter(Boolean)
      .slice(0, 6);
    if (titles.length > 0) return titles;
  }

  return [
    "Understand the problem and extract key constraints",
    "Identify the best method/formulas to apply",
    "Work through the solution carefully",
    "Validate result and assumptions",
    "Prepare final explained answer",
  ];
}

async function markExecutionTaskDone(userId: string, todoId?: string) {
  if (!todoId) return;
  await updateTodoStatusTool.invoke({
    userId,
    todoId,
    done: true,
  });
}

function extractUrls(message: string): string[] {
  const matches = message.match(URL_REGEX) ?? [];
  const normalized = matches.map((value) =>
    value.startsWith("http") ? value : `https://${value}`
  );
  return Array.from(new Set(normalized)).slice(0, 3);
}

function htmlToText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

async function fetchTextWithTimeout(url: string, timeoutMs = 8000): Promise<string> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: "GET",
      redirect: "follow",
      cache: "no-store",
      signal: controller.signal,
      headers: {
        "User-Agent":
          "Mozilla/5.0 (compatible; DeepAgent/1.0; +https://example.local)",
      },
    });
    if (!res.ok) return "";
    return await res.text();
  } catch {
    return "";
  } finally {
    clearTimeout(timeout);
  }
}

async function scrapeUrl(url: string): Promise<string> {
  const html = await fetchTextWithTimeout(url);
  if (!html) return "";

  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch?.[1]?.replace(/\s+/g, " ").trim() || "Untitled";
  const text = htmlToText(html).slice(0, 5000);
  if (!text) return "";

  return `Source: ${url}\nTitle: ${title}\nContent: ${text}`;
}

async function searchWeb(query: string): Promise<string> {
  const serpApiKey = process.env.SERPAPI_API_KEY;
  if (!serpApiKey) return "";

  const url =
    `https://serpapi.com/search.json?engine=google&num=5&q=${encodeURIComponent(
      query
    )}&api_key=${encodeURIComponent(serpApiKey)}`;
  const raw = await fetchTextWithTimeout(url, 9000);
  if (!raw) return "";

  try {
    const parsed = JSON.parse(raw) as {
      organic_results?: Array<{ title?: string; link?: string; snippet?: string }>;
    };
    const lines = (parsed.organic_results ?? [])
      .slice(0, 5)
      .map((item, idx) => {
        const title = item.title ?? "Untitled";
        const link = item.link ?? "";
        const snippet = item.snippet ?? "";
        return `${idx + 1}. ${title}\n${link}\n${snippet}`.trim();
      });

    return lines.length > 0 ? `Search Results:\n${lines.join("\n\n")}` : "";
  } catch {
    return "";
  }
}

async function buildWebContextForMessage(message: string): Promise<string> {
  const urls = extractUrls(message);
  const scrapedParts: string[] = [];

  for (const url of urls) {
    const scraped = await scrapeUrl(url);
    if (scraped) scrapedParts.push(scraped);
  }

  let searchContext = "";
  if (SEARCH_INTENT_REGEX.test(message) && urls.length === 0) {
    searchContext = await searchWeb(message);
  }

  const parts = [...scrapedParts, searchContext].filter(Boolean);
  if (parts.length === 0) return "";

  return `WEB_CONTEXT:\n${parts.join("\n\n---\n\n")}`;
}

async function summarizeForOffloading(
  label: string,
  text: string,
  llm: { invoke: (input: unknown) => Promise<unknown> },
  maxOutChars = 2200
): Promise<string> {
  if (!text.trim()) return "";
  const output = await llm.invoke([
    {
      role: "system",
      content:
        "You are a context offloader. Compress the provided content into concise, high-signal notes. Keep concrete facts, constraints, decisions, open questions, and numbers. Return plain text bullets only.",
    },
    {
      role: "user",
      content: `Label: ${label}\n\nContent:\n${text}`,
    },
  ]);

  const summarized = extractModelText(output).trim();
  if (!summarized) return "";
  return summarized.length <= maxOutChars
    ? summarized
    : summarized.slice(0, maxOutChars);
}

async function applyContextOffloading(
  params: {
    threadContext: string;
    memoryContext: string;
    webContext: string;
    message: string;
    topicMode: "continue" | "new";
    hardReset: boolean;
  },
  llm: { invoke: (input: unknown) => Promise<unknown> }
): Promise<string> {
  const { threadContext, memoryContext, webContext, message, topicMode, hardReset } = params;
  const parts: string[] = [];

  const threadLines = threadContext
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  const recentThread = threadLines.slice(-RECENT_THREAD_LINES).join("\n");
  const olderThread = threadLines.slice(0, Math.max(0, threadLines.length - RECENT_THREAD_LINES)).join("\n");

  if (!hardReset && topicMode === "continue" && recentThread) {
    parts.push(`RECENT_THREAD_CONTEXT:\n${recentThread}`);
  }
  if (!hardReset && topicMode === "continue" && olderThread) {
    const offloadedThread = await summarizeForOffloading(
      "Older thread context",
      olderThread,
      llm
    );
    if (offloadedThread) {
      parts.push(`OFFLOADED_THREAD_SUMMARY:\n${offloadedThread}`);
    }
  }

  if (!hardReset && memoryContext) {
    parts.push(memoryContext);
  }

  if (webContext) {
    const offloadedWeb =
      webContext.length > 3500
        ? await summarizeForOffloading("Web context", webContext, llm, 1800)
        : webContext;
    if (offloadedWeb) {
      parts.push(
        offloadedWeb.startsWith("WEB_CONTEXT:")
          ? offloadedWeb
          : `OFFLOADED_WEB_CONTEXT:\n${offloadedWeb}`
      );
    }
  }

  parts.push(`TOPIC_MODE: ${hardReset ? "HARD_RESET_NEW_TOPIC" : topicMode === "new" ? "NEW_TOPIC" : "CONTINUE_TOPIC"}`);
  parts.push(`CURRENT_USER_QUERY:\n${message}`);

  let merged = parts.filter(Boolean).join("\n\n");
  if (merged.length <= ACTIVE_CONTEXT_CHAR_BUDGET) return merged;

  const heavilyOffloaded = await summarizeForOffloading(
    "Merged context",
    merged,
    llm,
    ACTIVE_CONTEXT_CHAR_BUDGET - 500
  );
  merged = [
    heavilyOffloaded ? `HEAVILY_OFFLOADED_CONTEXT:\n${heavilyOffloaded}` : "",
    `CURRENT_USER_QUERY:\n${message}`,
  ]
    .filter(Boolean)
    .join("\n\n");
  return merged;
}

function shouldHardResetContext(message: string): boolean {
  const trimmed = message.trim();
  if (!trimmed) return false;
  return HARD_RESET_CONTEXT_REGEX.test(trimmed.toLowerCase());
}

function tokenizeTopicText(input: string): string[] {
  const stopwords = new Set([
    "the","a","an","and","or","but","if","then","to","for","of","in","on","at","with",
    "is","are","was","were","be","been","being","it","this","that","these","those",
    "i","you","we","they","he","she","my","your","our","their","as","from","by","about",
  ]);
  return input
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length > 2 && !stopwords.has(t));
}

function detectTopicMode(message: string, threadContext: string): "continue" | "new" {
  const trimmed = message.trim();
  if (!trimmed) return "continue";
  if (TOPIC_SHIFT_CUES_REGEX.test(trimmed)) return "new";

  const messageTokens = tokenizeTopicText(trimmed);
  if (messageTokens.length <= 3) return "continue";

  const recentLines = threadContext
    .split("\n")
    .slice(-20)
    .join(" ");
  const contextTokens = new Set(tokenizeTopicText(recentLines));
  if (contextTokens.size === 0) return "continue";

  let overlapCount = 0;
  for (const token of messageTokens) {
    if (contextTokens.has(token)) overlapCount += 1;
  }
  const overlapRatio = overlapCount / messageTokens.length;
  return overlapRatio < 0.12 ? "new" : "continue";
}

async function getThreadContext(
  userId: string,
  threadId: string,
  maxMessages = 80
): Promise<string> {
  try {
    const historyRaw = await readChatHistoryTool.invoke({ userId, threadId });
    const history = JSON.parse(historyRaw) as Array<{
      role?: string;
      content?: string;
      thinking?: string;
    }>;

    const scoped = history
      .slice(-maxMessages)
      .map((entry) => {
        const role = entry.role === "ai" ? "assistant" : entry.role || "user";
        const content = (entry.content || "").replace(/\s+/g, " ").trim();
        return content ? `${role}: ${content}` : "";
      })
      .filter((line) => line.length > 0);

    return scoped.join("\n");
  } catch {
    return "";
  }
}

function describeWeatherCode(code?: number): string {
  const map: Record<number, string> = {
    0: "clear sky",
    1: "mainly clear",
    2: "partly cloudy",
    3: "overcast",
    45: "foggy",
    48: "depositing rime fog",
    51: "light drizzle",
    53: "moderate drizzle",
    55: "dense drizzle",
    56: "light freezing drizzle",
    57: "dense freezing drizzle",
    61: "slight rain",
    63: "moderate rain",
    65: "heavy rain",
    66: "light freezing rain",
    67: "heavy freezing rain",
    71: "slight snow fall",
    73: "moderate snow fall",
    75: "heavy snow fall",
    77: "snow grains",
    80: "slight rain showers",
    81: "moderate rain showers",
    82: "violent rain showers",
    85: "slight snow showers",
    86: "heavy snow showers",
    95: "thunderstorm",
    96: "thunderstorm with slight hail",
    99: "thunderstorm with heavy hail",
  };
  if (code === undefined) return "unknown conditions";
  return map[code] ?? "unknown conditions";
}

async function getRealtimeWeatherReply(message: string): Promise<string | null> {
  const location = extractLocationFromWeatherQuery(message);
  const hasWeatherIntent = WEATHER_INTENT_REGEX.test(message);

  if (!hasWeatherIntent) {
    return null;
  }

  if (!location) {
    return "Sure, I can check that. Tell me the place (city or city, country), and I will fetch the current weather for you.";
  }

  try {
    const geoRes = await fetch(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(location)}&count=1&language=en&format=json`,
      { cache: "no-store" }
    );
    if (!geoRes.ok) {
      return `I couldn't fetch weather right now for "${location}". Please try again in a moment.`;
    }

    const geoJson = (await geoRes.json()) as OpenMeteoGeocodingResponse;
    const best = geoJson.results?.[0];
    if (!best) {
      return `I couldn't find "${location}". Try a format like "Hyderabad, India" or "Boston, US".`;
    }

    const weatherRes = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${best.latitude}&longitude=${best.longitude}&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=1`,
      { cache: "no-store" }
    );
    if (!weatherRes.ok) {
      return `I found "${best.name}" but couldn't fetch the latest weather right now. Please try again.`;
    }

    const weatherJson = (await weatherRes.json()) as OpenMeteoForecastResponse;
    const current = weatherJson.current ?? {};
    const daily = weatherJson.daily ?? {};

    const place = [best.name, best.admin1, best.country].filter(Boolean).join(", ");
    const summary = describeWeatherCode(current.weather_code);
    const temp = current.temperature_2m;
    const feels = current.apparent_temperature;
    const humidity = current.relative_humidity_2m;
    const wind = current.wind_speed_10m;
    const max = daily.temperature_2m_max?.[0];
    const min = daily.temperature_2m_min?.[0];
    const rainChance = daily.precipitation_probability_max?.[0];

    const lines = [
      `Current weather for ${place}: ${summary}.`,
      temp !== undefined ? `Temperature: ${temp}°C` : "",
      feels !== undefined ? `Feels like: ${feels}°C` : "",
      humidity !== undefined ? `Humidity: ${humidity}%` : "",
      wind !== undefined ? `Wind: ${wind} km/h` : "",
      max !== undefined && min !== undefined ? `Today: high ${max}°C, low ${min}°C` : "",
      rainChance !== undefined ? `Rain chance today: ${rainChance}%` : "",
    ].filter(Boolean);

    return lines.join("\n");
  } catch {
    return `I couldn't fetch live weather for "${location}" right now. Please try again shortly.`;
  }
}

function isLikelyLocationText(message: string): boolean {
  const trimmed = cleanLocation(message);
  if (!trimmed || trimmed.length < 2 || trimmed.length > 80) return false;
  if (/[0-9]/.test(trimmed)) return false;
  if (/[?!]/.test(trimmed)) return false;
  return /^[a-zA-Z\s,.'-]+$/.test(trimmed);
}

async function maybeResolveWeatherFollowupLocation(
  message: string,
  userId: string,
  threadId: string
): Promise<string | null> {
  if (!isLikelyLocationText(message)) return null;

  try {
    const historyRaw = await readChatHistoryTool.invoke({ userId, threadId });
    const history = JSON.parse(historyRaw) as Array<{ role?: string; content?: string }>;
    const lastAssistant = [...history].reverse().find((m) => m.role === "ai");
    const askedForPlace = (lastAssistant?.content ?? "")
      .toLowerCase()
      .includes("tell me the place");

    if (!askedForPlace) return null;
    return cleanLocation(message);
  } catch {
    return null;
  }
}

function isSaveToFileRequest(message: string): boolean {
  const text = message.trim();
  if (!text) return false;
  return SAVE_TO_FILE_INTENT_REGEX.test(text);
}

function extractFilenameFromSaveRequest(message: string): string {
  const fromQuotes = message.match(/["']([^"']+\.[a-zA-Z0-9]+)["']/);
  if (fromQuotes?.[1]) return fromQuotes[1].trim();

  const explicitPath = message.match(/\b(?:as|to|in)\s+([a-zA-Z0-9_.-]+\.[a-zA-Z0-9]+)\b/i);
  if (explicitPath?.[1]) return explicitPath[1].trim();

  const anyFile = message.match(/\b([a-zA-Z0-9_.-]+\.[a-zA-Z0-9]+)\b/);
  if (anyFile?.[1]) return anyFile[1].trim();

  return "latest-saved-response.md";
}

function extractSavedFileName(savedPath: string): string {
  const normalized = savedPath.replace(/\\/g, "/");
  const parts = normalized.split("/");
  return parts[parts.length - 1] || normalized;
}

async function getLastAssistantMessageForThread(
  userId: string,
  threadId: string
): Promise<string> {
  try {
    const historyRaw = await readChatHistoryTool.invoke({ userId, threadId });
    const history = JSON.parse(historyRaw) as Array<{ role?: string; content?: string }>;
    const lastAssistant = [...history].reverse().find((msg) => msg.role === "ai");
    return (lastAssistant?.content || "").trim();
  } catch {
    return "";
  }
}

export const POST = async (req: Request) => {
  try {

const body = await req.json();
console.log("POST /api/agent/stream HIT");
console.log("body:", body);

const { message, userId, threadId }: {
  message: string;
  userId: string;
  threadId: string;
} = body;

const llm = LLM.getInstance("cerebras");

// const agent = createAgent({
//   model: llm,
//   systemPrompt: "You are a helpful AI assistant that chat with User in...",
// });
const { logUserMsg, logLastAIMsg, getShortTermMemory, getLongTermMemory } = await createMemoryAgent({
  model: llm,
  userId,
  threadId,
});
const encoder=new TextEncoder();
const sse=(event:string,data:unknown)=>
    encoder.encode(`event:${event}\ndata: ${JSON.stringify(data)}\n\n`);

await writeToChatHistoryTool.invoke({
  messages: [{ role: "user", content: message,userId,threadId}]
});
await logUserMsg(message);

let streamingText = "";
let thinkingBuffer = "";

const stream = new ReadableStream({
  async start(controller) {
    try {
      const followupLocation = await maybeResolveWeatherFollowupLocation(
        message,
        userId,
        threadId
      );
      const weatherQuery = followupLocation
        ? `weather in ${followupLocation}`
        : message;
      const weatherReply = await getRealtimeWeatherReply(weatherQuery);
      const threadContext = await getThreadContext(userId, threadId);
      const shortTermMemory = await getShortTermMemory(14);
      const longTermMemory = await getLongTermMemory(2200);
      const webContext = await buildWebContextForMessage(message);
      const memoryContext = [
        shortTermMemory ? `STM_CONTEXT:\n${shortTermMemory}` : "",
        longTermMemory ? `LTM_CONTEXT:\n${longTermMemory}` : "",
      ]
        .filter(Boolean)
        .join("\n\n");
      const hardReset = shouldHardResetContext(message);
      const topicMode = detectTopicMode(message, threadContext);
      const enrichedContext = await applyContextOffloading(
        {
          threadContext,
          memoryContext,
          webContext,
          message,
          topicMode,
          hardReset,
        },
        llm as { invoke: (input: unknown) => Promise<unknown> }
      );
      if (weatherReply) {
        streamingText = weatherReply;
        await streamTextGradually(controller, sse, weatherReply);
        controller.enqueue(sse("end", { ok: true }));
        await writeToChatHistoryTool.invoke({
          messages: [{ role: "ai", thinking: "", content: streamingText, userId, threadId }],
        });
        await logLastAIMsg(streamingText);
        controller.close();
        return;
      }

      if (isSimpleChitChat(message)) {
        const quickReply = await llm.invoke([
          {
            role: "system",
            content:
              "You are a friendly assistant. For small talk, reply warmly in 1-3 short sentences and optionally ask one gentle follow-up. Use THREAD_CONTEXT to stay consistent with prior conversation.",
          },
          { role: "user", content: `THREAD_CONTEXT:\n${enrichedContext || "No prior context."}\n\nUser message:\n${message}` },
        ]);
        streamingText = extractModelText(quickReply) || "Hey! I am doing well. How can I help you today?";
        await streamTextGradually(controller, sse, streamingText);
        controller.enqueue(sse("end", { ok: true }));
        await writeToChatHistoryTool.invoke({
          messages: [{ role: "ai", thinking: "", content: streamingText, userId, threadId }],
        });
        await logLastAIMsg(streamingText);
        controller.close();
        return;
      }

      if (isSaveToFileRequest(message)) {
        const filename = extractFilenameFromSaveRequest(message);
        const contentToStore = await getLastAssistantMessageForThread(userId, threadId);

        if (!contentToStore) {
          streamingText =
            "I could not find a previous assistant answer in this conversation to store yet. Ask me something first, then say where to save it.";
        } else {
          const saveRaw = await write_file.invoke({
            filename,
            content: contentToStore,
          });
          const saveResult = safeParseJsonObject(saveRaw);
          const savedPath =
            typeof saveResult?.file === "string"
              ? saveResult.file
              : `sandbox/${filename}`;
          const displayName = extractSavedFileName(savedPath);
          streamingText = `Done. I stored it in sandbox/${displayName}.`;
        }

        await streamTextGradually(controller, sse, streamingText);
        controller.enqueue(sse("end", { ok: true }));
        await writeToChatHistoryTool.invoke({
          messages: [{ role: "ai", thinking: "", content: streamingText, userId, threadId }],
        });
        await logLastAIMsg(streamingText);
        controller.close();
        return;
      }

      if (isTodoProgressRequest(message)) {
        const summary = await applyTodoProgressUpdate(
          message,
          userId,
          llm as { invoke: (input: unknown) => Promise<unknown> }
        );
        streamingText =
          summary.total === 0
            ? "Sure, I checked Agent's Task panel, but there are no tasks to update yet."
            : `Sure, I updated Agent's Task panel. Marked ${summary.completed} task(s) as completed and kept ${summary.keptPending} task(s) pending.`;
        await streamTextGradually(controller, sse, streamingText);
        controller.enqueue(sse("end", { ok: true }));
        await writeToChatHistoryTool.invoke({
          messages: [{ role: "ai", thinking: "", content: streamingText, userId, threadId }],
        });
        await logLastAIMsg(streamingText);
        controller.close();
        return;
      }

      if (isTodoListRequest(message)) {
        const { createdCount, duplicateCount } = await generateAndStoreTodos(
          message,
          enrichedContext,
          userId,
          llm as { invoke: (input: unknown) => Promise<unknown> }
        );
        streamingText =
          createdCount > 0
            ? `Sure, I generated a todo list and added ${createdCount} tasks to Agent's Task panel. Want me to prioritize them next?`
            : duplicateCount > 0
              ? "Sure, I checked your request and your todo list already has similar tasks in Agent's Task panel. Want me to reprioritize them instead?"
              : "Sure, I generated a starter todo list in Agent's Task panel. Want me to customize it for a specific deadline or goal?";
        await streamTextGradually(controller, sse, streamingText);
        controller.enqueue(sse("end", { ok: true }));
        await writeToChatHistoryTool.invoke({
          messages: [{ role: "ai", thinking: "", content: streamingText, userId, threadId }],
        });
        await logLastAIMsg(streamingText);
        controller.close();
        return;
      }

      const useQuantFlow = isQuantitativeQuestion(message);
      const executionTaskTitles = useQuantFlow
        ? QUANT_SUBAGENT_DEFINITIONS.map((definition) => definition.name)
        : await generateExecutionTaskTitles(
            message,
            enrichedContext,
            llm as { invoke: (input: unknown) => Promise<unknown> }
          );
      const selectedDefinitions = useQuantFlow
        ? QUANT_SUBAGENT_DEFINITIONS
        : executionTaskTitles.map((title) => ({
            name: title,
            prompt: `You are a specialist agent for this specific execution task: "${title}". Produce focused findings that directly help answer the user's question accurately.`,
          }));
      const executionTaskIds = await initializeExecutionTasks(
        userId,
        executionTaskTitles
      );

      const subAgentStates = await runSpecialistSubAgents(
        message,
        enrichedContext,
        llm as { invoke: (input: unknown) => Promise<unknown> },
        (nextStates) => {
          controller.enqueue(
            sse("sub_agents", { sub_agents: nextStates })
          );
        },
        selectedDefinitions,
        async (stepIndex) => {
          await markExecutionTaskDone(userId, executionTaskIds[stepIndex]);
        }
      );

      thinkingBuffer = subAgentStates
        .map(
          (agent) =>
            `${agent.sub_agent_name}: ${agent.content || "No findings."}`
        )
        .join("\n\n");
      await emitChunkedEvent(controller, sse, "thinking", thinkingBuffer);

      const synthesized = await synthesizeFinalAnswer(
        message,
        enrichedContext,
        subAgentStates,
        llm as { invoke: (input: unknown) => Promise<unknown> },
        useQuantFlow,
        executionTaskTitles,
        true
      );
      const maybeVerified = useQuantFlow
        ? await verifyQuantitativeAnswer(
            message,
            synthesized,
            llm as { invoke: (input: unknown) => Promise<unknown> }
          )
        : synthesized;
      const separated = splitLeakedThinking(maybeVerified);
      if (separated.thinking) {
        thinkingBuffer += `\n\nResponse Agent: ${separated.thinking}`;
      }
      streamingText = separated.answer || maybeVerified;

      await streamTextGradually(controller, sse, streamingText);

      controller.enqueue(sse("end",{ok:true}));
      await writeToChatHistoryTool.invoke({
        messages:[{
          role:"ai",
          thinking:thinkingBuffer,
          content:streamingText,
          userId,
          threadId,
          sub_agents: subAgentStates,
        }]
      });
      await logLastAIMsg(streamingText);
      controller.close();

    } catch (error) {
        console.log("Error:", (error as Error)?.message);
controller.enqueue(
  sse("error", { error: (error as Error)?.message })
);
controller.close();
    }
  },
});
    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
      },
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return new Response(JSON.stringify({ ok: false, error: message }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
  //console.log("POST /api/agent/streams");

};

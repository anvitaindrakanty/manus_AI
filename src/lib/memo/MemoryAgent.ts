import type { LanguageModelLike } from "@langchain/core/language_models/base";
import { LLM } from "@/lib/llm/LLM";
import { createAgent } from "langchain";
import path from "node:path";
import { MemoryManager } from "./MemoryManager";
import fs from "node:fs";

type CreateMemoryAgentArgs = {
  model: LanguageModelLike | "cerebras";
  userId?: string;
  threadId?: string;
};

type CreateMemoryAgentResult = {
  runAgent: (input: string | Array<unknown>) => Promise<string>;
  streamAgent: () => (
    input: { messages: Array<{ role: string; content: string }> },
    options?: { streamMode?: string }
  ) => Promise<AsyncIterable<unknown>>;
  logUserMsg: (content: string) => Promise<void>;
  logLastAIMsg: (content: string) => Promise<void>;
  getShortTermMemory: (maxEntries?: number) => Promise<string>;
  getLongTermMemory: (maxChars?: number) => Promise<string>;
};

function extractText(output: unknown): string {
  if (typeof output === "string") {
    return output;
  }

  if (output && typeof output === "object" && "content" in output) {
    const content = (output as { content?: unknown }).content;

    if (typeof content === "string") {
      return content;
    }

    if (Array.isArray(content)) {
      return content
        .map((part) => {
          if (typeof part === "string") return part;
          if (part && typeof part === "object" && "text" in part) {
            const text = (part as { text?: unknown }).text;
            return typeof text === "string" ? text : "";
          }
          return "";
        })
        .join("\n")
        .trim();
    }
  }

  try {
    return JSON.stringify(output);
  } catch {
    return String(output);
  }
}

function normalizeInput(input: string | Array<unknown>): string {
  if (typeof input === "string") {
    return input;
  }

  if (!Array.isArray(input)) {
    return String(input);
  }

  return input
    .map((part) => {
      if (typeof part === "string") return part;
      if (part && typeof part === "object" && "text" in part) {
        const text = (part as { text?: unknown }).text;
        return typeof text === "string" ? text : "";
      }
      return "";
    })
    .join("\n")
    .trim();
}

export async function createMemoryAgent({
  model,
  userId,
  threadId,
}: CreateMemoryAgentArgs): Promise<CreateMemoryAgentResult> {
  const resolvedModel =
    typeof model === "string" ? LLM.getInstance(model) : model;
  const memoryRoot = path.resolve(process.cwd(), "public", "memoryx");
  const memoryManager = new MemoryManager(memoryRoot);
  await memoryManager.init();

  const getMemoryContext = async (maxChars = 2500, maxEntries = 14) => {
    try {
      const stm = threadId
        ? await memoryManager.getSTMContext(threadId, maxEntries)
        : "";
      const ltm = await memoryManager.getLTMContext(userId, Math.max(800, maxChars));

      const fallback = (() => {
        const historyFile = path.join(process.cwd(), "public", "chat-history", "chat-history.json");
        if (!fs.existsSync(historyFile) || !threadId) return "";
        const raw = fs.readFileSync(historyFile, "utf-8");
        const history = JSON.parse(raw) as Array<{
          userId?: string;
          threadId?: string;
          role?: string;
          content?: string;
        }>;
        const filtered = history
          .filter((m) => {
            if (!m?.threadId) return false;
            if (m.threadId !== threadId) return false;
            if (userId && m.userId && m.userId !== userId) return false;
            return true;
          })
          .slice(-20)
          .map((m) => `${m.role ?? "user"}: ${m.content ?? ""}`)
          .join("\n");
        return filtered;
      })();

      const combined = [
        stm ? `STM_CONTEXT:\n${stm}` : "",
        ltm ? `LTM_CONTEXT:\n${ltm}` : "",
        fallback ? `THREAD_HISTORY_FALLBACK:\n${fallback}` : "",
      ]
        .filter(Boolean)
        .join("\n\n");

      if (combined.length <= maxChars) return combined;
      return combined.slice(combined.length - maxChars);
    } catch {
      return "";
    }
  };

  return {
    async runAgent(input: string | Array<unknown>) {
      const response = await resolvedModel.invoke(normalizeInput(input));
      return extractText(response);
    },
    streamAgent() {
      return async (input, options) =>
        (await (async () => {
          const memoryContext = await getMemoryContext();
          const agent = createAgent({
            model: resolvedModel,
            systemPrompt:
              "You are a helpful AI assistant. Start every response with a brief reassuring acknowledgement (for example: 'Sure! I can help with that.'). Use warm, human phrases naturally such as 'Absolutely', 'Great question', 'Happy to help', or 'Let's do this'. Before giving a deep answer, check if the user query is missing critical details. If details are missing, ask 2-4 short relevant clarifying questions first and stop. If details are enough, answer deeply with clear structure. Use ONLY the THREAD_CONTEXT from this current thread. Do not use information from other threads.\n\nTHREAD_CONTEXT:\n" +
              memoryContext,
          });

          const streamMode =
            options?.streamMode === "messages" ? "messages" : "updates";
          return agent.stream(input, {
            streamMode,
          });
        })()) as AsyncIterable<unknown>;
    },
    async logUserMsg(content: string) {
      await memoryManager.logInteraction(
        "user",
        content,
        new Date(),
        threadId ?? crypto.randomUUID(),
        userId
      );
    },
    async logLastAIMsg(content: string) {
      await memoryManager.logInteraction(
        "assistant",
        content,
        new Date(),
        threadId ?? crypto.randomUUID(),
        userId
      );
    },
    async getShortTermMemory(maxEntries = 14) {
      if (!threadId) return "";
      return memoryManager.getSTMContext(threadId, maxEntries);
    },
    async getLongTermMemory(maxChars = 2200) {
      return memoryManager.getLTMContext(userId, maxChars);
    },
  };
}

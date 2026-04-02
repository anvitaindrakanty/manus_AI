import { createAgent } from "langchain";
import { Annotation, END, START, StateGraph } from "@langchain/langgraph";
import type { LanguageModelLike } from "@langchain/core/language_models/base";
import { LLM } from "@/lib/llm/LLM";

const DEEP_AGENT_SYSTEM_PROMPT = `
You are DeepAgent, an expert explainer assistant.

Goals:
1) Answer the user's question directly and accurately.
2) Add useful context that the user likely needs next.
3) Keep output practical, clear, and skimmable.
4) Behave like a strong interactive assistant: clarify first when needed, then go deep.
5) Use warm, reassuring, human-like language.

Style:
- Do NOT use a fixed template in every response.
- Avoid repetitive section headers like "More context" / "What to do next" unless genuinely useful.
- Vary structure naturally based on the question, like ChatGPT-style conversational replies.
- Keep responses concise for simple questions and detailed for complex ones.

Rules:
- Do not refuse with generic "I don't have access" language unless truly required.
- Do not reveal chain-of-thought.
- Prefer gentle human-gesture phrases where natural:
  "Sure!", "Absolutely", "Great question", "Happy to help", "Let's do this".
`;

const CLARIFY_PROMPT = `
You are a helpful assistant.
The user request is underspecified. Ask 2-4 short, highly relevant clarifying questions.
Start with a warm sentence like "Sure! Happy to help."
Then add the line: "To give you the best answer, I need a few details:"
Then list concise questions.
Do not provide the full solution yet.
`;

const INFO_QUERY_REGEX =
  /\b(what|why|how|explain|difference|compare|best|overview|guide|tell me|meaning|uses?|build|create|implement|plan|design)\b/i;

const SMALL_TALK_REGEX =
  /^(hi|hello|hey|thanks|thank you|good morning|good afternoon|good evening|ok|okay|cool|nice)\b/i;

export function shouldUseDeepAgent(message: string): boolean {
  const text = message.trim();
  if (!text) return false;
  if (SMALL_TALK_REGEX.test(text.toLowerCase())) return false;
  // Use DeepAgent for most meaningful prompts, not only explicit question words.
  return INFO_QUERY_REGEX.test(text) || text.split(/\s+/).length >= 4;
}

type DeepAgentArgs = {
  message: string;
  model?: LanguageModelLike;
};

function extractText(output: unknown): string {
  if (typeof output === "string") return output;
  if (output && typeof output === "object" && "content" in output) {
    const content = (output as { content?: unknown }).content;
    if (typeof content === "string") return content;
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
  return "";
}

function ensureAcknowledgement(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) return "Sure! I can help with that.";

  const lower = trimmed.toLowerCase();
  const startsWithAck =
    lower.startsWith("sure") ||
    lower.startsWith("absolutely") ||
    lower.startsWith("of course") ||
    lower.startsWith("great question") ||
    lower.startsWith("happy to help") ||
    lower.startsWith("let's ") ||
    lower.startsWith("yes") ||
    lower.startsWith("certainly") ||
    lower.startsWith("definitely");

  if (startsWithAck) return trimmed;
  return `Sure! I can help with that.\n\n${trimmed}`;
}

function isLikelyUnderspecified(message: string): boolean {
  const text = message.trim();
  if (!text) return true;

  const wordCount = text.split(/\s+/).length;
  if (wordCount <= 4) return true;

  const broadIntent =
    /\b(help|project|app|code|system|plan|roadmap|improve|optimize|build|create)\b/i.test(
      text
    );
  const hasConstraint =
    /\b(using|with|for|in|deadline|budget|stack|database|frontend|backend|api|language|framework)\b/i.test(
      text
    );

  if (broadIntent && !hasConstraint) return true;
  return false;
}

const DeepAgentState = Annotation.Root({
  message: Annotation<string>,
  route: Annotation<"clarify" | "answer">,
  response: Annotation<string>,
});

type DeepState = typeof DeepAgentState.State;

function buildDeepAgentGraph(model: LanguageModelLike) {
  const routerNode = async (state: DeepState) => {
    const route = isLikelyUnderspecified(state.message) ? "clarify" : "answer";
    return { route };
  };

  const clarifyNode = async (state: DeepState) => {
    const clarifier = createAgent({
      model,
      systemPrompt: CLARIFY_PROMPT,
    });
    const result = await clarifier.invoke({
      messages: [{ role: "user", content: state.message }],
    });
    const last = result.messages[result.messages.length - 1];
    const response = ensureAcknowledgement(
      extractText(last) || "Sure! Happy to help. Could you share a bit more detail?"
    );
    return { response };
  };

  const answerNode = async (state: DeepState) => {
    const expert = createAgent({
      model,
      systemPrompt: DEEP_AGENT_SYSTEM_PROMPT,
    });
    const result = await expert.invoke({
      messages: [{ role: "user", content: state.message }],
    });
    const last = result.messages[result.messages.length - 1];
    const response = ensureAcknowledgement(
      extractText(last) || "Sure! I can help with that. Could you share a bit more detail on your goal?"
    );
    return { response };
  };

  return new StateGraph(DeepAgentState)
    .addNode("router", routerNode)
    .addNode("clarify", clarifyNode)
    .addNode("answer", answerNode)
    .addEdge(START, "router")
    .addConditionalEdges("router", (state: DeepState) => state.route, [
      "clarify",
      "answer",
    ])
    .addEdge("clarify", END)
    .addEdge("answer", END)
    .compile();
}

export async function answerWithDeepAgent({
  message,
  model,
}: DeepAgentArgs): Promise<string> {
  const resolvedModel = model ?? LLM.getInstance("cerebras");
  const graph = buildDeepAgentGraph(resolvedModel);
  const output = await graph.invoke({
    message,
    route: "answer",
    response: "",
  });

  const finalText =
    (output as { response?: string }).response ??
    "Sure! I can help with that. Could you share a bit more detail on your goal?";

  return ensureAcknowledgement(finalText);
}

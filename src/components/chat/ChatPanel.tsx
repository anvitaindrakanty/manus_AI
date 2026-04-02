"use client";

import { useEffect, useRef, useState } from "react";
import { MessageBubble } from "./chatbox/MessageBubble";
import ChatInput from "./chatbox/ChatInput";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import {
  addUserAndAiPlaceholder,
  appendToAgentComputerFile,
  appendToAssistantThinking,
  appendToLastMessage,
  clearRunningSubAgents,
  clearChat,
  getChatHistory,
  startAgentComputerFile,
  setRunningSubAgents,
  toggleAgentComputer,
  toggleAiWorkspace,
} from "@/store/chatSlice";
import { updateThreadTitle } from "@/lib/api/threads";
import { fetchThreads } from "@/store/threadSlice";
import { getSession, useSession } from "next-auth/react";

function buildThreadTitleFromMessage(message: string): string {
  return message.replace(/\s+/g, " ").trim().slice(0, 48);
}

type AgentFileMeta = {
  extension: string;
  language: string;
};

function inferAgentFileMeta(prompt: string): AgentFileMeta {
  const text = prompt.toLowerCase();

  const byLanguage: Array<{ pattern: RegExp; extension: string; language: string }> = [
    { pattern: /\btypescript|tsx\b/, extension: "ts", language: "typescript" },
    { pattern: /\bjavascript|node\.?js|node|express\b/, extension: "js", language: "javascript" },
    { pattern: /\bpython|py\b/, extension: "py", language: "python" },
    { pattern: /\bc\+\+|cpp\b/, extension: "cpp", language: "cpp" },
    { pattern: /\bc#|csharp\b/, extension: "cs", language: "csharp" },
    { pattern: /\bjava\b/, extension: "java", language: "java" },
    { pattern: /\bgolang|go\b/, extension: "go", language: "go" },
    { pattern: /\brust|rs\b/, extension: "rs", language: "rust" },
    { pattern: /\bphp\b/, extension: "php", language: "php" },
    { pattern: /\bruby|rb\b/, extension: "rb", language: "ruby" },
    { pattern: /\bswift\b/, extension: "swift", language: "swift" },
    { pattern: /\bkotlin|kt\b/, extension: "kt", language: "kotlin" },
    { pattern: /\bsql\b/, extension: "sql", language: "sql" },
    { pattern: /\bhtml\b/, extension: "html", language: "html" },
    { pattern: /\bcss\b/, extension: "css", language: "css" },
    { pattern: /\bjson\b/, extension: "json", language: "json" },
    { pattern: /\bbash|shell|sh\b/, extension: "sh", language: "bash" },
  ];

  for (const candidate of byLanguage) {
    if (candidate.pattern.test(text)) {
      return { extension: candidate.extension, language: candidate.language };
    }
  }

  const codeIntent =
    /\b(code|coding|function|class|script|program|implement|debug|refactor|algorithm|api|component|endpoint|query)\b/.test(
      text
    ) || /```/.test(prompt);

  if (codeIntent) {
    return { extension: "ts", language: "typescript" };
  }

  return { extension: "md", language: "markdown" };
}

export default function ChatPanel({ userId, threadId }: { userId?: string; threadId: string }) {
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const { threads } = useAppSelector((state) => state.thread);
  const { data: session } = useSession();
  const sessionUser = session?.user as
    | { id?: string | null; email?: string | null }
    | undefined;
  const effectiveUserId = userId || sessionUser?.id || sessionUser?.email || "";

  const resolveUserId = async (): Promise<string> => {
    if (effectiveUserId) return effectiveUserId;

    const freshSession = await getSession();
    const freshUser = freshSession?.user as
      | { id?: string | null; email?: string | null }
      | undefined;
    const fromSession = freshUser?.id ?? freshUser?.email ?? "";
    if (fromSession) return fromSession;

    const fromThread = threads.find((t) => t.threadId === threadId)?.userId ?? "";
    if (fromThread) return fromThread;

    try {
      const res = await fetch(`/api/threads?threadId=${encodeURIComponent(threadId)}`, {
        method: "GET",
        cache: "no-store",
      });
      if (!res.ok) return "";

      const data = (await res.json()) as Array<{ userId?: string }> | { userId?: string };
      if (Array.isArray(data)) {
        return data[0]?.userId ?? "";
      }
      return data?.userId ?? "";
    } catch {
      return "";
    }
  };

  const sendMessage = async () => {
    if (!input.trim() || loading) return;
    const resolvedUserId = await resolveUserId();
    if (!resolvedUserId) {
      console.error("Cannot send message: missing userId in session/thread lookup");
      return;
    }
    const userMessage = input.trim();
    const fileMeta = inferAgentFileMeta(userMessage);
    setInput("");
    setLoading(true);
    dispatch(clearRunningSubAgents());

    dispatch(
      addUserAndAiPlaceholder({
        role: "user",
        content: userMessage,
        userId: resolvedUserId,
        threadId,
        thinking: "",
      })
    );
    dispatch(
      startAgentComputerFile({
        name: `response-${new Date().toISOString().replace(/[:.]/g, "-")}.${fileMeta.extension}`,
        language: fileMeta.language,
        userPrompt: userMessage,
        createdAt: new Date().toISOString(),
      })
    );

    const currentThread = threads.find((thread) => thread.threadId === threadId);
    const needsTitleUpdate = !!currentThread &&
      /^(new chat|new thread)$/i.test(currentThread.title.trim());
    if (needsTitleUpdate) {
      try {
        const newTitle = buildThreadTitleFromMessage(userMessage) || "New Chat";
        await updateThreadTitle(resolvedUserId, threadId, newTitle);
        dispatch(fetchThreads(resolvedUserId));
      } catch (titleError) {
        console.error("Failed to update thread title:", titleError);
      }
    }

    try {
      const res = await fetch("/api/agent/streams", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          message: userMessage,
          userId: resolvedUserId,
          threadId,
        }),
      });

      if (!res.ok || !res.body) {
        let serverMessage = "Failed to stream response";
        try {
          const errorData = await res.json();
          if (errorData?.error) {
            serverMessage = String(errorData.error);
          }
        } catch {
          // keep default message
        }
        throw new Error(serverMessage);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split("\n\n");
        buffer = events.pop() ?? "";

        for (const rawEvent of events) {
          const lines = rawEvent.split("\n");
          const eventLine = lines.find((line) => line.startsWith("event:"));
          const dataLine = lines.find((line) => line.startsWith("data:"));
          if (!eventLine || !dataLine) continue;

          const eventType = eventLine.replace("event:", "").trim();
          const payloadText = dataLine.replace("data:", "").trim();
          let payload: {
            message?: string;
            thinking?: string;
            error?: string;
            sub_agents?: Array<{
              sub_agent_name: string;
              content?: string;
              loading: boolean;
            }>;
          } = {};

          try {
            payload = JSON.parse(payloadText);
          } catch {
            continue;
          }

          if (eventType === "message" && payload.message) {
            dispatch(appendToLastMessage(payload.message));
            dispatch(appendToAgentComputerFile(payload.message));
          }

          if (eventType === "thinking" && payload.thinking) {
            dispatch(appendToAssistantThinking(payload.thinking));
          }
          if (eventType === "sub_agents" && payload.sub_agents) {
            dispatch(setRunningSubAgents(payload.sub_agents));
          }

          if (eventType === "error") {
            throw new Error(payload.error || "Streaming error");
          }
        }
      }
    } catch (error) {
      console.error("Send message failed:", error);
    } finally {
      setLoading(false);
    }
  };
  const dispatch = useAppDispatch();

  const { messages, error, loading: historyLoading, runningSubAgents, aiWorkspaceOpen, agentComputerOpen } = useAppSelector(
    (state) => state.chat
  );
  const latestAiMessageIndex = messages.reduce(
    (lastIndex, msg, index) => (msg.role === "ai" ? index : lastIndex),
    -1
  );

  useEffect(() => {
    if (!threadId) return;
    dispatch(clearChat());
    dispatch(getChatHistory({ userId: effectiveUserId || undefined, threadId }));
  }, [effectiveUserId, threadId, dispatch]);

  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    if (loading) {
      el.scrollTop = el.scrollHeight;
      return;
    }
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, loading]);

  return (
    <div className="flex h-full w-full flex-col bg-slate-50">
      <div
        ref={scrollContainerRef}
        className="flex-1 overflow-y-auto px-4 py-6 space-y-4"
      >
        {historyLoading && (
          <p className="text-sm text-slate-500">Loading chat history...</p>
        )}
        {error && (
          <p className="text-sm text-red-600">{error}</p>
        )}
        {messages.map((msg, index) => (
          <MessageBubble
            key={index}
            message={msg}
            liveSubAgents={index === latestAiMessageIndex ? runningSubAgents : undefined}
          />
        ))}

        <div ref={bottomRef} />
      </div>

      <div className="border-t border-slate-200 bg-white">
        <ChatInput
          input={input}
          setInput={setInput}
          sendMessage={sendMessage}
          loading={loading}
          onToggleWorkspace={() => dispatch(toggleAiWorkspace())}
          onToggleAgentComputer={() => dispatch(toggleAgentComputer())}
          workspaceOpen={aiWorkspaceOpen}
          agentComputerOpen={agentComputerOpen}
        />

      </div>
    </div>
  );
}

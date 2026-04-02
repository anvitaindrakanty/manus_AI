"use client";

import { memo } from "react";
import { cn } from "@/lib/utils";
import { ConvertMarkdownToText } from "./ConvertMarkdownToText";
import { ChatMessage } from "@/lib/api/threads";
import { SubAgentVerticalUI, type AgentData } from "./agent-ui/SubAgentVerticalUI";
import { RunningSubAgent } from "@/store/chatSlice";

function splitLeakedThinking(content: string) {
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
      lower.includes("i should ") ||
      lower.includes("i need to ") ||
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

export const MessageBubble = memo(function MessageBubble({
  message,
  liveSubAgents,
}: {
  message: ChatMessage;
  liveSubAgents?: RunningSubAgent[];
}) {
  const isUser = message.role === "user";
  const leaked = !isUser && !message.thinking ? splitLeakedThinking(message.content) : null;
  const displayContent = leaked?.answer?.trim() || message.content;
  const messageSubAgents: AgentData[] = (message.sub_agents || []).map((agent) => ({
    sub_agent_name: agent.sub_agent_name,
    content: agent.content,
    loading: Boolean(agent.loading),
  }));
  const mergedSubAgents: AgentData[] =
    liveSubAgents && liveSubAgents.length > 0
      ? liveSubAgents.map((agent) => ({
          sub_agent_name: agent.sub_agent_name,
          content: agent.content,
          loading: agent.loading,
        }))
      : messageSubAgents;

  return (
    <div
      className={cn(
        "flex group",
        isUser ? "justify-end" : "justify-start"
      )}
    >
      <div
        className={cn(
          "max-w-[75%] rounded-2xl px-4 py-3 text-sm relative",
          isUser
            ? "bg-slate-200 text-gray-900 rounded-br-sm"
            : "bg-white text-slate-800 rounded-bl-sm"
        )}
      >
        {!isUser &&(
          <p className="mb-1 text-[11px] font-semibold text-slate-500">
            AI
          </p>
        )}
        {/* Message Content */}
        {isUser ? (
          <p className="whitespace-pre-line leading-relaxed">
            {message.content}
          </p>
        ) : (
          <div className="prose prose-sm max-w-none leading-relaxed">
            <ConvertMarkdownToText text={displayContent} />
          </div>
        )}
        {!isUser && mergedSubAgents.length > 0 && (
          <div className="mt-3 border-t border-slate-100 pt-2">
            <SubAgentVerticalUI agents={mergedSubAgents} />
          </div>
        )}
      </div>
    </div>
  );
});

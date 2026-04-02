"use client";

import React, { useState } from "react";
import { Sparkles, Cpu, ChevronDown, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { ConvertMarkdownToText } from "../ConvertMarkdownToText";

export interface AgentData {
  sub_agent_name: string;
  content?: string;
  loading: boolean;
}
export const SubAgentVerticalUI = ({ agents }: { agents: AgentData[] }) => {
  if (!agents || agents.length === 0) return null;

  return (
    <div className="my-6 mx-auto animate-in slide-in-from-left-2 duration-500">
      {/* Header */}
      <div className="flex items-center gap-2 mb-3 px-1">
        <div className="bg-purple-100 p-1 rounded">
          <Sparkles size={16} className="text-purple-500" />
        </div>
        <span className="text-sm font-semibold text-gray-600">
          Specialist Agents: {agents.length}
        </span>
      </div>

      {/* Vertical List */}
      <div className="flex flex-col gap-3">
        {agents.map((agent, index) => (
          <SubAgentToggleCard
            key={`${agent.sub_agent_name}-${index}`}
            agent={agent}
          />
        ))}
      </div>
    </div>
  );
};
const SubAgentToggleCard = ({ agent }: { agent: AgentData }) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const [isSimulating, setIsSimulating] = useState(false);
  const isProcessing = agent.loading || isSimulating;

  const handleToggle = () => {
    // If no content and not already processing, simulate processing
    if (!agent.content && !isProcessing) {
      setIsSimulating(true);

      setTimeout(() => {
        setIsSimulating(false);
      }, 2000); // simulate processing
    }
    setIsExpanded((prev) => !prev);
  };

  return (
    <div
      className={cn(
        "overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm transition-all hover:shadow-md"
      )}
    >
      <button
        type="button"
        onClick={handleToggle}
        className="flex w-full items-center justify-between px-3 py-2 text-left"
      >
        <div className="flex min-w-0 items-center gap-2">
          {isProcessing ? (
            <Loader2 size={16} className="animate-spin text-blue-500" />
          ) : (
            <Cpu size={16} className="text-slate-500" />
          )}
          <span className="truncate text-sm font-medium text-slate-800">
            {agent.sub_agent_name}
          </span>
        </div>
        <ChevronDown
          size={16}
          className={cn(
            "text-slate-400 transition-transform",
            isExpanded && "rotate-180"
          )}
        />
      </button>

      {isExpanded && (
        <div className="border-t border-gray-100 px-3 py-2">
          {isProcessing ? (
            <p className="text-xs text-slate-500">Working...</p>
          ) : (
            <ConvertMarkdownToText text={agent.content || "No update yet."} />
          )}
        </div>
      )}
    </div>
  );
};

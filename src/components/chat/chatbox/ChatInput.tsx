"use client";

import React, { memo } from "react";
import { Bot, Laptop, Loader2, SendHorizontal } from "lucide-react";
import { cn } from "@/lib/utils";

type ChatInputProps = {
  input: string;
  setInput: (value: string) => void;
  sendMessage: () => void;
  loading: boolean;
  onToggleWorkspace: () => void;
  onToggleAgentComputer: () => void;
  workspaceOpen: boolean;
  agentComputerOpen: boolean;
};

const ChatInput = memo(
  ({
    input,
    setInput,
    sendMessage,
    loading,
    onToggleWorkspace,
    onToggleAgentComputer,
    workspaceOpen,
    agentComputerOpen,
  }: ChatInputProps) => {
    return (
      <div className="bg-slate-50 px-6 py-4">
        <div className="rounded-2xl border border-indigo-400 p-3 shadow-sm">

           
          <textarea
            rows={2}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                sendMessage();
              }
            }}
            placeholder="Ask assistant, use @ to mention PDFs or / to access"
            className="w-full resize-none border-none bg-transparent text-sm outline-none"
        
          />

          
          <div className="mt-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onToggleWorkspace}
                className={cn(
                  "inline-flex h-8 w-8 items-center justify-center rounded-md border transition",
                  workspaceOpen
                    ? "border-indigo-300 bg-indigo-50 text-indigo-600"
                    : "border-slate-200 bg-white text-slate-500 hover:bg-slate-100"
                )}
                title="Toggle AI Workspace"
                aria-label="Toggle AI Workspace"
              >
                <Laptop className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={onToggleAgentComputer}
                className={cn(
                  "inline-flex h-8 w-8 items-center justify-center rounded-md border transition",
                  agentComputerOpen
                    ? "border-indigo-300 bg-indigo-50 text-indigo-600"
                    : "border-slate-200 bg-white text-slate-500 hover:bg-slate-100"
                )}
                title="Toggle Agent Computer"
                aria-label="Toggle Agent Computer"
              >
                <Bot className="h-4 w-4" />
              </button>
            </div>

            <button
              onClick={sendMessage}
              disabled={!input.trim() || loading}
              className={cn(
                "flex h-9 items-center justify-center rounded-full px-4 transition",
                input.trim()
                  ? "bg-indigo-500 hover:bg-indigo-600"
                  : "bg-indigo-300 cursor-not-allowed"
              )}
            >
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin text-white" />
              ) : (
                <SendHorizontal className="h-4 w-4 text-white" />
              )}
            </button>
          </div>
        </div>
      </div>
    );
  }
);

ChatInput.displayName = "ChatInput";

export default ChatInput;

"use client";

import { useState } from "react";
import { useSelector } from "react-redux";
import { cn } from "@/lib/utils";
import BaseModal from "@/components/modal/BaseModal";
import {
  FileText,
  ExternalLink,
  Globe,
  ChevronLeft,
  ChevronRight,
  Eye,
} from "lucide-react";
import { Prism as SyntaxHighlighter } from "react-syntax-highlighter";
import { oneLight } from "react-syntax-highlighter/dist/esm/styles/prism";

type FileMedia = {
  type: "file";
  name: string;
  content: string;
  language: string;
  userPrompt?: string;
  createdAt?: string;
  updatedAt?: string;
};

type ImageMedia = {
  type: "image";
  src: string;
};

type MediaItem = FileMedia | ImageMedia;

export default function AgentComputer() {
  const [menuOpen] = useState(true);
  const [activeIndex, setActiveIndex] = useState(Number.MAX_SAFE_INTEGER);
  const [isReportOpen, setIsReportOpen] = useState(false);
  const [reportContent, setReportContent] = useState("");

  const agentComputerFiles = useSelector(
    (state: {
      chat?: {
        agentComputerFiles?: Array<{
          name: string;
          content: string;
          language: string;
          userPrompt?: string;
          createdAt?: string;
          updatedAt?: string;
        }>;
      };
    }) =>
      state.chat?.agentComputerFiles ?? []
  );

  const stopTyping = () => {
    // kept intentionally no-op after removing typing animation state
  };

  const goToPrev = () => {
    if (media.length === 0) return;
    stopTyping();
    setActiveIndex((prev) => {
      const current = prev >= media.length ? media.length - 1 : prev;
      return current > 0 ? current - 1 : media.length - 1;
    });
  };

  const goToNext = () => {
    if (media.length === 0) return;
    stopTyping();
    setActiveIndex((prev) => {
      const current = prev >= media.length ? media.length - 1 : prev;
      return current < media.length - 1 ? current + 1 : 0;
    });
  };

  const media: MediaItem[] = (() => {
    return agentComputerFiles.map((entry) => ({
      type: "file",
      name: entry.name,
      content: entry.content,
      language: entry.language || "markdown",
      userPrompt: entry.userPrompt,
      createdAt: entry.createdAt,
      updatedAt: entry.updatedAt,
    }));
  })();

  const formatTime = (value?: string): string => {
    if (!value) return new Date().toLocaleTimeString();
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return new Date().toLocaleTimeString();
    return date.toLocaleTimeString();
  };

  const buildConversationReportForCurrentFile = (item?: MediaItem) => {
    if (!item || item.type !== "file") {
      return "No conversation entries available for this file.";
    }

    const answer = item.content?.trim() ?? "";
    if (!answer) return "No answer available yet for this file.";

    const normalized = answer.replace(/\s+/g, " ").trim();
    const sentenceChunks = normalized
      .split(/(?<=[.!?])\s+/)
      .map((part) => part.trim())
      .filter(Boolean);
    const summaryPoints =
      sentenceChunks.length > 0
        ? sentenceChunks.slice(0, 4).map((line) => `- ${line}`)
        : [`- ${normalized.slice(0, 320)}${normalized.length > 320 ? "..." : ""}`];

    const promptLine = item.userPrompt?.trim()
      ? `Question: ${item.userPrompt.trim()}`
      : "Question: (not captured)";
    const timeLine = `Generated: ${formatTime(item.updatedAt || item.createdAt)}`;

    return [
      "Summary of this answer",
      promptLine,
      timeLine,
      "",
      ...summaryPoints,
    ].join("\n");
  };

  const safeActiveIndex =
    media.length === 0 ? 0 : activeIndex >= media.length ? media.length - 1 : activeIndex;
  const currentItem = media[safeActiveIndex];

  const renderContent = () => {
    if (!currentItem) {
      return (
        <div className="flex h-full flex-col items-center justify-center gap-4 text-gray-400">
          <div className="flex h-16 w-16 items-center justify-center rounded-full border border-dashed bg-gray-50">
            <FileText className="text-gray-300" />
          </div>
          <p className="text-sm font-medium">Waiting for AI actions...</p>
        </div>
      );
    }

    if (currentItem.type === "image") {
      return (
        <div className="relative h-full w-full overflow-hidden rounded-xl border border-gray-200">
          <img
            src={currentItem.src}
            alt="AI vision output"
            className="h-full w-full object-cover"
          />
        </div>
      );
    }

    return (
      <div className="flex h-full w-full flex-col">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="rounded-md bg-blue-50 p-1.5">
              <FileText size={14} className="text-blue-600" />
            </div>
            <span className="text-sm font-bold text-gray-800">{currentItem.name}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              setReportContent(buildConversationReportForCurrentFile(currentItem));
              setIsReportOpen(true);
            }}
            className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2 py-1 text-[10px] font-bold uppercase text-blue-700 hover:bg-blue-100"
          >
            <Eye size={12} />
            View
          </button>
        </div>

        <div className="flex-1 overflow-auto rounded-xl border border-gray-200 bg-white">
          <SyntaxHighlighter
            language={currentItem.language}
            style={oneLight}
            className="m-0 p-5 text-sm"
          >
            {currentItem.content}
          </SyntaxHighlighter>
        </div>
      </div>
    );
  };

  return (
    <div className="relative flex h-full w-full bg-gray-50/50 p-3">
      <aside
        className={cn(
          "flex h-full w-full flex-col overflow-hidden rounded-xl border bg-white shadow-sm transition-all duration-500",
          menuOpen ? "opacity-100" : "invisible w-0 opacity-0"
        )}
      >
        <div className="flex items-center justify-between border-b border-gray-100 px-6 py-4">
          <div className="flex gap-2">
            <div className="h-3 w-3 rounded-full bg-[#FF5F57]" />
            <div className="h-3 w-3 rounded-full bg-[#FFBC2E]" />
            <div className="h-3 w-3 rounded-full bg-[#28C840]" />
          </div>
        </div>

        <div className="flex items-center gap-3 bg-gray-50/50 px-6 py-3">
          <div className="ml-auto flex items-center gap-1">
            <button
              onClick={goToPrev}
              disabled={media.length <= 1}
              className="rounded-md p-1.5 hover:bg-gray-200 disabled:opacity-30"
            >
              <ChevronLeft size={18} />
            </button>
            <button
              onClick={goToNext}
              disabled={media.length <= 1}
              className="rounded-md p-1.5 hover:bg-gray-200 disabled:opacity-30"
            >
              <ChevronRight size={18} />
            </button>
          </div>

          <div className="flex flex-1 items-center gap-3 rounded-xl border border-gray-200 bg-white px-4 py-2">
            <Globe size={14} className="text-gray-400" />
            <span className="truncate font-mono text-[11px] text-gray-400">
              {currentItem
                ? currentItem.type === "image"
                  ? "manus.ai/vision/output"
                  : `manus.ai/workspace/${currentItem.name}`
                : "Waiting AI instruction..."}
            </span>
          </div>
          <ExternalLink size={16} className="text-gray-300" />
        </div>

        <div className="min-h-0 flex-1 p-6">{renderContent()}</div>

        {media.length > 0 && (
          <div className="flex justify-between border-t border-gray-100 bg-gray-50 px-8 py-3 text-[10px] text-gray-500">
            <span>
              Entry {safeActiveIndex + 1} of {media.length}
            </span>
            <span>Agent Computer</span>
          </div>
        )}
      </aside>

      <BaseModal
        isOpen={isReportOpen}
        onClose={() => setIsReportOpen(false)}
        title="Conversation Report"
        maxWidthClassName="max-w-4xl"
      >
        <pre className="whitespace-pre-wrap break-words text-sm leading-6 text-slate-800">
          {reportContent}
        </pre>
      </BaseModal>
    </div>
  );
}

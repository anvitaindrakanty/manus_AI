"use client";

import AgentComputer from "./AgentComputer";
import { cn } from "@/lib/utils";
import { useAppSelector } from "@/store/hooks";

export default function AgentComputerWrapper() {
  const isOpen = useAppSelector((state) => state.chat.agentComputerOpen);

  return (
    <div
      className={cn(
        "h-full min-w-0 overflow-hidden transition-all duration-300",
        isOpen ? "w-[40rem] border-l border-slate-200" : "w-0 border-l-0"
      )}
    >
      {isOpen ? <AgentComputer /> : null}
    </div>
  );
}

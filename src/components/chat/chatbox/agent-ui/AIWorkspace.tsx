"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { Sparkles } from "lucide-react";
import TaskCard, { type TaskCardTodo } from "./TaskCard";
import { getSession, useSession } from "next-auth/react";
import { useAppSelector } from "@/store/hooks";

interface AIWorkspaceProps {
  userId?: string;
  threadId?: string;
}

export default function AIWorkspace({ userId = "", threadId = "" }: AIWorkspaceProps) {
  const [todos, setTodos] = useState<TaskCardTodo[]>([]);
  const [todosLoaded, setTodosLoaded] = useState(false);
  const [resolvedUserId, setResolvedUserId] = useState(userId);
  const { data: session } = useSession();
  const sessionUser = session?.user as
    | { id?: string | null; email?: string | null }
    | undefined;
  const messages = useAppSelector((state) => state.chat.messages);

  const latestUserMessage =
    [...messages].reverse().find((msg) => msg.role === "user" && (msg.content || "").trim())
      ?.content || "";
  const workspaceOpen = useAppSelector((state) => state.chat.aiWorkspaceOpen);
  const isQuantOrComplexQuestion =
    /\b(physics|math|calculate|solve|equation|force|velocity|acceleration|momentum|energy|prove|derive)\b/i.test(
      latestUserMessage
    );
  const shouldShowOngoingTasks =
    /\b(todo|to-?do|task|tasks|task list|checklist)\b/i.test(latestUserMessage) ||
    isQuantOrComplexQuestion ||
    todos.length > 0;
  const visibleTodos = shouldShowOngoingTasks ? todos : [];

  useEffect(() => {
    let isCancelled = false;

    async function resolveWorkspaceUserId() {
      if (userId) {
        if (!isCancelled) setResolvedUserId(userId);
        return;
      }

      const fromHookSession = sessionUser?.id || sessionUser?.email || "";
      if (fromHookSession) {
        if (!isCancelled) setResolvedUserId(fromHookSession);
        return;
      }

      const freshSession = await getSession();
      const freshUser = freshSession?.user as
        | { id?: string | null; email?: string | null }
        | undefined;
      const fromFreshSession = freshUser?.id || freshUser?.email || "";
      if (fromFreshSession) {
        if (!isCancelled) setResolvedUserId(fromFreshSession);
        return;
      }

      if (!threadId) {
        if (!isCancelled) setResolvedUserId("");
        return;
      }

      try {
        const res = await fetch(`/api/threads?threadId=${encodeURIComponent(threadId)}`, {
          method: "GET",
          cache: "no-store",
        });
        if (!res.ok) throw new Error("Failed to resolve thread user");
        const data = (await res.json()) as Array<{ userId?: string }> | { userId?: string };
        const fromThreadLookup = Array.isArray(data)
          ? data[0]?.userId ?? ""
          : data?.userId ?? "";
        if (!isCancelled) setResolvedUserId(fromThreadLookup);
      } catch {
        if (!isCancelled) setResolvedUserId("");
      }
    }

    resolveWorkspaceUserId();
    return () => {
      isCancelled = true;
    };
  }, [userId, threadId, sessionUser?.id, sessionUser?.email]);

  useEffect(() => {
    let isCancelled = false;

    async function loadTodos() {
      if (!resolvedUserId) {
        if (!isCancelled) {
          setTodos([]);
          setTodosLoaded(true);
        }
        return;
      }

      try {
        const res = await fetch(`/api/todos?userId=${encodeURIComponent(resolvedUserId)}`, {
          method: "GET",
          cache: "no-store",
        });
        if (!res.ok) throw new Error("Failed to load todos");

        const payload = (await res.json()) as {
          todos?: Array<{
            id?: string;
            title?: string;
            task?: string;
            done?: boolean;
            status?: string;
            createdAt?: string;
            updatedAt?: string;
          }>;
        };
        const rawTodos = [...(payload.todos ?? [])].sort((a, b) => {
          const aTime = new Date(a.updatedAt || a.createdAt || 0).getTime();
          const bTime = new Date(b.updatedAt || b.createdAt || 0).getTime();
          return bTime - aTime;
        });
        const mapped: TaskCardTodo[] = rawTodos.map((todo, index) => {
          const rawStatus = (todo.status || "").toLowerCase();
          const mappedStatus =
            rawStatus === "complete" || rawStatus === "completed"
              ? "complete"
              : rawStatus === "in-progress" || rawStatus === "in_progress"
                ? "in-progress"
                : rawStatus === "pending"
                  ? "pending"
                  : todo.done
                    ? "complete"
                    : index === 0
                      ? "in-progress"
                      : "pending";

          return {
            id: todo.id || `todo-${index + 1}`,
            task: todo.title || todo.task || `Task ${index + 1}`,
            status: mappedStatus,
          };
        });

        if (!isCancelled) {
          setTodos(mapped);
          setTodosLoaded(true);
        }
      } catch {
        if (!isCancelled) {
          setTodos([]);
          setTodosLoaded(true);
        }
      }
    }

    loadTodos();
    const intervalId = window.setInterval(loadTodos, 2000);
    return () => {
      isCancelled = true;
      window.clearInterval(intervalId);
    };
  }, [resolvedUserId]);

  return (
    <div className="relative flex h-full">
      <aside
        className={cn(
          "flex h-full flex-col overflow-hidden bg-white transition-all duration-300 ease-in-out",
          workspaceOpen ? "w-72 border-r border-slate-200 opacity-100" : "w-0 border-r-0 opacity-0"
        )}
      >
        <div className="flex h-full flex-col">
          <div className="flex items-center justify-between border-b px-4 py-3">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-700">
              <Sparkles size={16} />
              AI Workspace
            </h2>
          </div>

          <div className="space-y-4 px-4 pb-4 pt-3">
            <section>
              <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                Ongoing Tasks
              </div>
              <TaskCard todos={todosLoaded ? visibleTodos : undefined} />
            </section>
          </div>
        </div>
      </aside>
    </div>
  );
}

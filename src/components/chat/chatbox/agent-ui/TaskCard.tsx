import React, { useState } from "react";
import {
  Check,
  MonitorPlay,
  ChevronDown,
  Loader2,
  Circle,
} from "lucide-react";

type TaskStatus = "complete" | "in-progress" | "pending";
export type TaskCardTodo = {
  id: string;
  task: string;
  status: TaskStatus;
};

const StatusIcon = ({ status }: { status?: TaskStatus }) => {
  if (status === "complete") {
    return (
      <Check
        size={18}
        strokeWidth={2.5}
        className="text-green-500 mt-0.5"
      />
    );
  }
  if (status === "in-progress") {
    return (
      <Loader2
        size={18}
        className="text-blue-500 animate-spin mt-0.5"
      />
    );
  }

  return <Circle size={18} className="text-gray-300 mt-0.5" />;
};

const TaskCard = ({ todos }: { todos?: TaskCardTodo[] }) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const normalizedTodos = todos ?? [];

  const completedTodos = normalizedTodos.filter((t) => t.status === "complete").length;
  const activeTask =
    normalizedTodos.find((t) => t.status === "in-progress") ||
    normalizedTodos.find((t) => t.status === "pending") ||
    normalizedTodos[normalizedTodos.length - 1] ||
    null;

  if (!isExpanded) {
    return (
      <button
        type="button"
        onClick={() => setIsExpanded(true)}
        className="flex w-full items-center justify-between rounded-xl border border-slate-200 bg-white px-3 py-2 text-left transition hover:border-slate-300"
      >
        <div className="flex min-w-0 items-center gap-3">
          <StatusIcon status={activeTask?.status} />
          <span className="truncate text-sm font-medium text-slate-800">
            {activeTask?.task || "No ongoing tasks"}
          </span>
        </div>
        <div className="ml-3 flex shrink-0 items-center gap-2">
            <span className="text-xs font-medium text-slate-500">
            {completedTodos} / {normalizedTodos.length}
          </span>
          <ChevronDown
            size={16}
            className="-rotate-90 text-slate-400"
          />
        </div>
      </button>
    );
  }

  return (
    <div className="w-full rounded-xl border border-slate-200 bg-white p-4">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-sm font-semibold tracking-wide text-slate-900">
          Agent&apos;s Task
        </h2>
        <div className="flex items-center gap-2 text-slate-500">
          <button
            type="button"
            className="rounded-md p-1.5 transition hover:bg-slate-100 hover:text-slate-700"
          >
            <MonitorPlay size={18} />
          </button>
          <button
            type="button"
            onClick={() => setIsExpanded(false)}
            className="rounded-md bg-slate-100 p-1.5 text-slate-700 transition hover:bg-slate-200"
          >
            <ChevronDown size={18} />
          </button>
        </div>
      </div>

      <div className="rounded-lg border border-slate-200 p-3">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-medium text-slate-900">Task progress</h3>
          <span className="text-xs font-medium text-slate-500">
            {completedTodos} / {normalizedTodos.length}
          </span>
        </div>

        <ul className="space-y-2">
          {normalizedTodos.length === 0 ? (
            <li className="text-sm text-slate-500">No ongoing tasks</li>
          ) : normalizedTodos.map((task) => {
            const isComplete = task.status === "complete";
            const isInProgress = task.status === "in-progress";

            return (
              <li key={task.id} className="flex items-center gap-2.5">
                <StatusIcon status={task.status} />
                <span
                  className={`text-sm ${
                    isComplete
                      ? "text-slate-400"
                      : isInProgress
                        ? "text-blue-600"
                        : "text-slate-800"
                  }`}
                >
                  {task.task}
                </span>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
};

export default TaskCard;

"use client";
import { useEffect } from "react";
import { FileText, MessageSquare, Plus } from "lucide-react";
import { getSession, useSession } from "next-auth/react";
import { useParams, usePathname, useRouter } from "next/navigation";
import { createThread } from "@/lib/api/threads";
import { fetchThreads, fetchThreadsByThreadId } from "@/store/threadSlice";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { clearChat } from "@/store/chatSlice";
import AccountButton from "@/components/accounts/AccountButton";
import { cn } from "@/lib/utils";
export default function Sidebar({ userIdFromServer = "" }: { userIdFromServer?: string }) {
  const { data: session, status } = useSession();
  const sessionUser = session?.user as
    | { id?: string | null; email?: string | null }
    | undefined;
  const userId = userIdFromServer || sessionUser?.id || sessionUser?.email || "";
  const router = useRouter();
  const pathname = usePathname();
  const params = useParams<{ threadid?: string }>();
  const currentThreadId = params?.threadid || "";

  const dispatch = useAppDispatch();
  const { threads } = useAppSelector((state) => state.thread);
  const aiWorkspaceOpen = useAppSelector((state) => state.chat.aiWorkspaceOpen);
  const threadIdentity =
    threads.find((thread) => thread.threadId === currentThreadId)?.userId ||
    threads[0]?.userId ||
    "";
  const accountIdentity = userId || threadIdentity;

  useEffect(() => {
    if (userId) {
      dispatch(fetchThreads(userId));
    } else if (currentThreadId) {
      dispatch(fetchThreadsByThreadId(currentThreadId));
    }
  }, [dispatch, userId, currentThreadId]);

  const createNewThread = async () => {
    try {
      let effectiveUserId = userId;
      if (!effectiveUserId) {
        const freshSession = await getSession();
        const freshUser = freshSession?.user as
          | { id?: string | null; email?: string | null }
          | undefined;
        effectiveUserId = freshUser?.id ?? freshUser?.email ?? "";
      }
      if (!effectiveUserId && threads.length > 0) {
        effectiveUserId = threads[0]?.userId || "";
      }

      if (!effectiveUserId) {
        console.warn("New chat skipped: user id still unavailable.");
        return;
      }

      const thread = await createThread(effectiveUserId);
      if (!thread?.threadId) {
        console.error("Thread creation failed: missing threadId in response.");
        return;
      }
      dispatch(clearChat());
      dispatch(fetchThreads(effectiveUserId));
      router.push(`/chat/${thread.threadId}`);
    } catch (error) {
      console.error("Failed to create new chat:", error);
    }
  };

  return (
    <aside
      className={cn(
        "flex h-full shrink-0 flex-col overflow-hidden bg-white transition-all duration-300 ease-in-out",
        aiWorkspaceOpen
          ? "w-0 border-r-0 p-0 opacity-0"
          : "w-72 border-r border-slate-200 p-4 opacity-100"
      )}
    >
      <div className="mb-4 text-lg font-semibold">Chats</div>

      <button
        type="button"
        onClick={createNewThread}
        disabled={status === "loading"}
        className="mb-4 flex w-full items-center gap-2 rounded-xl bg-slate-100 px-4 py-3 text-sm font-medium hover:bg-slate-200 disabled:cursor-wait disabled:opacity-60"
      >
        <Plus size={16} />
        <span>New Chat</span>
      </button>

      <div className="mb-2 text-xs font-semibold text-slate-500">Recent</div>

      <nav className="space-y-1 overflow-y-auto">
        {threads.length === 0 ? (
          <div className="flex flex-col items-center justify-center pt-10 text-slate-400">
            <MessageSquare size={36} className="mb-2 opacity-40" />
            <span className="text-sm">No threads yet</span>
          </div>
        ) : (
          threads.map((thread) => (
            <button
              key={thread.threadId}
              onClick={() => router.push(`/chat/${thread.threadId}`)}
              className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-slate-100 ${
                pathname === `/chat/${thread.threadId}` ? "bg-slate-100" : ""
              }`}
            >
              <FileText size={16} />
              <span className="truncate">{thread.title}</span>
            </button>
          ))
        )}
      </nav>

      <div className="mt-auto border-t border-slate-200 pt-4">
        <AccountButton fallbackIdentity={accountIdentity} />
      </div>
    </aside>
  );
}

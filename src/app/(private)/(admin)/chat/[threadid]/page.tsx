import ChatPanel from "@/components/chat/ChatPanel";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import AIWorkspace from "@/components/chat/chatbox/agent-ui/AIWorkspace";
import AgentComputerWrapper from "@/components/chat/chatbox/agent-ui/AgentComputerWrapper";
import Sidebar from "@/components/chat/SideBar";
import { redirect } from "next/navigation";

export default async function Page({
  params,
}: {
  params: Promise<{ threadid?: string }> | { threadid?: string };
}) {
  const resolvedParams = await Promise.resolve(params);
  const threadId = resolvedParams?.threadid?.trim() || "";
  if (!threadId) {
    redirect("/chat");
  }

  const session = await getServerSession(authOptions);
  const sessionUser = session?.user as
    | { id?: string | null; email?: string | null }
    | undefined;
  const userId = sessionUser?.id ?? sessionUser?.email ?? "";

  return (
    <div className="grid h-screen w-screen grid-cols-[auto_minmax(0,1fr)_auto] bg-zinc-50 font-sans dark:bg-black">
      {/* LEFT COLUMN (Chat History or AI Workspace) */}
      <div className="flex h-full min-w-0">
        <Sidebar userIdFromServer={userId} />
        <AIWorkspace userId={userId} threadId={threadId} />
      </div>

      {/* CENTER CHAT AREA */}
      <main className="flex min-w-0 overflow-hidden">
        <ChatPanel userId={userId} threadId={threadId} />
      </main>

      {/* RIGHT AGENT COMPUTER */}
      <AgentComputerWrapper />
    </div>
  );
}

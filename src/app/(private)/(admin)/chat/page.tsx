import { redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { createThreadHistoryTool, getAllThreadsByUserTool } from "@/lib/tools/threadTools";

function parseThreadLookup(
  raw: unknown
): { redirectThreadId?: string } | null {
  if (!raw) return null;
  if (typeof raw === "object" && raw !== null) {
    return raw as { redirectThreadId?: string };
  }
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (parsed && typeof parsed === "object") {
        return parsed as { redirectThreadId?: string };
      }
    } catch {
      return null;
    }
  }
  return null;
}

export default async function ChatIndexPage() {
  const session = await getServerSession(authOptions);
  const sessionUser = session?.user as
    | { id?: string | null; email?: string | null }
    | undefined;
  const userId = sessionUser?.id ?? sessionUser?.email ?? "";

  if (!userId) {
    redirect("/login");
  }

  const rawResult = await getAllThreadsByUserTool.invoke({ userId });
  const result = parseThreadLookup(rawResult);

  if (!result?.redirectThreadId) {
    const rawThread = await createThreadHistoryTool.invoke({
      userId,
      title: "New Thread",
    });
    if (typeof rawThread === "string") {
      try {
        const parsed = JSON.parse(rawThread) as { threadId?: string };
        if (parsed?.threadId) {
          redirect(`/chat/${parsed.threadId}`);
        }
      } catch {
        // fallback below
      }
    }
    redirect("/chat");
  }

  redirect(`/chat/${result.redirectThreadId}`);
}

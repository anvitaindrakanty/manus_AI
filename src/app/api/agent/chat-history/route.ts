import { readChatHistoryTool } from "@/lib/tools/chathistoryTools";
import { NextResponse } from "next/server";

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const userId = searchParams.get("userId") ?? undefined;
    const threadId = searchParams.get("threadId");
    if (!threadId) {
      return NextResponse.json(
        { ok: false, message: "threadId is required" },
        { status: 400 }
      );
    }

    const retrievedMessages = await readChatHistoryTool.invoke({ userId, threadId });
    const messages = JSON.parse(retrievedMessages);

    return NextResponse.json({ messages });
  } catch (err: unknown) {
    console.error("GET /api/agent/chat-history failed:", err);
    return NextResponse.json(
      { ok: false, message: "Failed to load chat history" },
      { status: 500 }
    );
  }
}

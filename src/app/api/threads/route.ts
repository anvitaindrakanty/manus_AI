import { NextResponse } from "next/server";
import fs from "node:fs";
import path from "node:path";
import {
  createThreadHistoryTool,
  getAllThreadsByUserTool,
  updateThreadTitleTool,
} from "@/lib/tools/threadTools";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { userId, title } = body;

    if (!userId) {
      return NextResponse.json({ error: "userId is required" }, { status: 400 });
    }

    const result = await createThreadHistoryTool.invoke({ userId, title });
    if (typeof result === "string") {
      try {
        return NextResponse.json(JSON.parse(result));
      } catch {
        return NextResponse.json({ error: result }, { status: 500 });
      }
    }
    return NextResponse.json(result);
  } catch (error) {
    console.error("Create thread API error:", error);
    return NextResponse.json(
      { error: "Failed to create thread" },
      { status: 500 }
    );
  }
}

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    let userId = searchParams.get("userId");
    const threadId = searchParams.get("threadId");

    if (!userId && threadId) {
      const threadFile = path.join(process.cwd(), "public", "threads", "threads.json");
      if (fs.existsSync(threadFile)) {
        const raw = fs.readFileSync(threadFile, "utf-8");
        const allThreads = JSON.parse(raw) as Array<{
          userId?: string;
          threadId?: string;
        }>;
        const found = allThreads.find((t) => t.threadId === threadId);
        if (found?.userId) {
          userId = found.userId;
        }
      }
    }

    if (!userId) {
      return NextResponse.json({ error: "userId is required" }, { status: 400 });
    }

    const result = await getAllThreadsByUserTool.invoke({ userId });
    if (typeof result === "string") {
      try {
        const parsed = JSON.parse(result);
        return NextResponse.json(Array.isArray(parsed) ? parsed : []);
      } catch {
        return NextResponse.json({ error: result }, { status: 500 });
      }
    }

    return NextResponse.json(Array.isArray(result.threads) ? result.threads : []);
  } catch (error) {
    console.error("Get threads API error:", error);
    return NextResponse.json(
      { error: "Failed to fetch threads" },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  try {
    const body = await req.json();
    const { userId, threadId, title } = body;

    if (!userId || !threadId || !title) {
      return NextResponse.json(
        { error: "userId, threadId and title are required" },
        { status: 400 }
      );
    }

    const result = await updateThreadTitleTool.invoke({ userId, threadId, title });
    if (typeof result === "string" && result.toLowerCase().includes("failed")) {
      return NextResponse.json({ error: result }, { status: 500 });
    }

    return NextResponse.json({ ok: true, message: result });
  } catch (error) {
    console.error("PATCH /api/threads error:", error);
    return NextResponse.json(
      { error: "Failed to update thread title" },
      { status: 500 }
    );
  }
}

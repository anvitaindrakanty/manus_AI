import { NextResponse } from "next/server";
import { listTodosTool } from "@/lib/deepAgent/todoTools";

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const userId = searchParams.get("userId");

    if (!userId) {
      return NextResponse.json({ error: "userId is required" }, { status: 400 });
    }

    const result = await listTodosTool.invoke({ userId });
    const todos = JSON.parse(result) as Array<Record<string, unknown>>;
    return NextResponse.json({ todos });
  } catch (error) {
    console.error("GET /api/todos failed:", error);
    return NextResponse.json(
      { error: "Failed to load todos" },
      { status: 500 }
    );
  }
}

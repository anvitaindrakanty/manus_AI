import { NextResponse } from "next/server";
import { edit_file, read_file, write_file,ls, grep } from "@/lib/deepAgent/fsTools";

export async function GET() {
  try {
    const result = await grep.invoke({ pattern: "worl" });
    const parsed = typeof result === "string" ? JSON.parse(result) : result;

    if (parsed?.ok) {
      const lines: string[] = Array.isArray(parsed.matches)
        ? parsed.matches
            .map((m: { file?: string; line?: number; text?: string }) =>
              `${m.file ?? ""}:${m.line ?? 0} ${m.text ?? ""}`.trim()
            )
            .filter(Boolean)
        : [];
      const output = lines.length > 0 ? lines.join("\n") : "no matches";

      return NextResponse.json({
        message: "task created",
        r: output,
      });
    }

    return NextResponse.json(
      { message: "task created", r: parsed?.message ?? "update failed" },
      { status: 400 }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message ?? "Failed to run /api/test" },
      { status: err?.status || 500 }
    );
  }
}

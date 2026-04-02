import fs from "node:fs";
import path from "node:path";
import { tool } from "@langchain/core/tools";
import { z } from "zod";

const ROOT = process.cwd();
const OUTPUT_DIR = path.join(ROOT, "sandbox");

if (!fs.existsSync(OUTPUT_DIR)) {
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
}

export const write_file = tool(
  async ({ filename, content }) => {
    const safeName = filename.replace(/[^a-zA-Z0-9_.-]/g, "_");
    const targetPath = path.join(OUTPUT_DIR, safeName);
    fs.writeFileSync(targetPath, content, "utf-8");
    return JSON.stringify({ ok: true, file: targetPath });
  },
  {
    name: "write_file",
    description: "Write content to a file inside sandbox",
    schema: z.object({
      filename: z.string().min(1),
      content: z.string(),
    }),
  }
);

export const read_file = tool(
  async ({ filename }) => {
    const safeName = filename.replace(/[^a-zA-Z0-9_.-]/g, "_");
    const targetPath = path.join(OUTPUT_DIR, safeName);

    if (!fs.existsSync(targetPath)) {
      return JSON.stringify({ ok: false, message: "File not found", file: targetPath });
    }

    const content = fs.readFileSync(targetPath, "utf-8");
    return JSON.stringify({ ok: true, file: targetPath, content });
  },
  {
    name: "read_file",
    description: "Read content from a file inside sandbox",
    schema: z.object({
      filename: z.string().min(1),
    }),
  }
);

export const edit_file = tool(
  async ({ filename, old_str, new_str }) => {
    const safeName = filename.replace(/[^a-zA-Z0-9_.-]/g, "_");
    const targetPath = path.join(OUTPUT_DIR, safeName);

    if (!fs.existsSync(targetPath)) {
      return JSON.stringify({
        ok: false,
        message: "File not found",
        file: targetPath,
      });
    }

    const current = fs.readFileSync(targetPath, "utf-8");
    if (!current.includes(old_str)) {
      if (current.includes(new_str)) {
        return JSON.stringify({
          ok: true,
          message: "successfully updated",
          file: targetPath,
          content: current,
        });
      }

      return JSON.stringify({
        ok: false,
        message: "old_str not found in file",
        file: targetPath,
      });
    }

    const updated = current.replace(old_str, new_str);
    fs.writeFileSync(targetPath, updated, "utf-8");
    return JSON.stringify({
      ok: true,
      message: "successfully updated",
      file: targetPath,
      content: updated,
    });
  },
  {
    name: "edit_file",
    description:
      "Edit a file in sandbox by replacing first occurrence of old_str with new_str",
    schema: z.object({
      filename: z.string().min(1),
      old_str: z.string(),
      new_str: z.string(),
    }),
  }
);

export const ls = tool(
  async ({ dir = "." }) => {
    const safeDir = dir.replace(/[^a-zA-Z0-9_.-/\\]/g, "_");
    const targetDir = path.resolve(OUTPUT_DIR, safeDir);

    if (!targetDir.startsWith(OUTPUT_DIR)) {
      return JSON.stringify({ ok: false, message: "Invalid directory path" });
    }

    if (!fs.existsSync(targetDir)) {
      return JSON.stringify({
        ok: false,
        message: "Directory not found",
        dir: targetDir,
      });
    }

    const entries = fs.readdirSync(targetDir, { withFileTypes: true }).map((entry) => ({
      name: entry.name,
      type: entry.isDirectory() ? "dir" : "file",
    }));

    return JSON.stringify({ ok: true, dir: targetDir, entries });
  },
  {
    name: "ls",
    description: "List files/directories inside sandbox",
    schema: z.object({
      dir: z.string().optional(),
    }),
  }
);

export const grep = tool(
  async ({ pattern, dir = "." }) => {
    const safeDir = dir.replace(/[^a-zA-Z0-9_.-/\\]/g, "_");
    const targetDir = path.resolve(OUTPUT_DIR, safeDir);

    if (!targetDir.startsWith(OUTPUT_DIR)) {
      return JSON.stringify({ ok: false, message: "Invalid directory path" });
    }

    if (!fs.existsSync(targetDir)) {
      return JSON.stringify({
        ok: false,
        message: "Directory not found",
        dir: targetDir,
      });
    }

    const regex = new RegExp(pattern, "i");
    const matches: Array<{ file: string; line: number; text: string }> = [];

    const walk = (currentDir: string) => {
      const entries = fs.readdirSync(currentDir, { withFileTypes: true });
      for (const entry of entries) {
        const fullPath = path.join(currentDir, entry.name);
        if (entry.isDirectory()) {
          walk(fullPath);
          continue;
        }

        try {
          const content = fs.readFileSync(fullPath, "utf-8");
          const lines = content.split(/\r?\n/);
          lines.forEach((lineText, idx) => {
            if (regex.test(lineText)) {
              matches.push({
                file: path.relative(OUTPUT_DIR, fullPath),
                line: idx + 1,
                text: lineText,
              });
            }
          });
        } catch {
          // Ignore non-text/unreadable files
        }
      }
    };

    walk(targetDir);
    return JSON.stringify({ ok: true, dir: targetDir, count: matches.length, matches });
  },
  {
    name: "grep",
    description: "Search for a pattern in files under sandbox",
    schema: z.object({
      pattern: z.string().min(1),
      dir: z.string().optional(),
    }),
  }
);

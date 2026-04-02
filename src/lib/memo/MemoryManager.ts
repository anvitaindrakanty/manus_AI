import { promises as fs } from "node:fs";
import path from "node:path";
import { appendAFile, createAFile, emptyFile, readFile } from "./tools/fileSystemTools";
function todayDateString(now=new Date()){
    return now.toISOString().slice(0,10);
}
export function nowTimeString(now=new Date()){
    return now.toTimeString().slice(0,8);
}
type STMEntry = {
  role: string;
  content: string;
  threadId: string;
  userId?: string;
  ts: string;
};
async function fileExists(filePath: string) {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}
export class MemoryManager {
  private memoryRoot: string;

  constructor(memoryRoot: string) {
    this.memoryRoot = path.resolve(memoryRoot);
  }
  async emptyAFileContent(){
    await emptyFile(this.memoryRoot,this.todayLogPath())
  }
  resolve(relativePath: string) {
  const fullPath = path.resolve(this.memoryRoot, relativePath);

  if (!fullPath.startsWith(this.memoryRoot)) {
    throw new Error(`Invalid memory path: ${relativePath}`);
  }

  return fullPath;
}
async init(){
    await this.ensureCoreFiles();

}
async ensureCoreFiles() {
  const defaults = [
    {
      path: "MEMORY.md",
      content: "# LONGTERM MEMORY\n\n",
    },
    {
      path: "ltm/README.md",
      content: "# LTM\nPer-user long-term memory notes.\n",
    },
    {
      path: "stm/README.md",
      content: "# STM\nPer-thread short-term memory buffers.\n",
    },
    {
      path: "archive/DAILY_LOG_ARCHIVE.md",
      content: "# DAILY LOG ARCHIVE\n\n",
    },
  ];

  await this.ensureTodayLog();

  for (const file of defaults) {
    const fullPath = this.resolve(file.path);
    if(!(await fileExists(fullPath))){
        await createAFile(this.memoryRoot,file.path,file.content);
    }
  }
}
todayLogPath(now=new Date()){
    return `${todayDateString(now)}.md`
}
async ensureTodayLog(now = new Date()) {
  const relativePath = this.todayLogPath();
  const fullPath = this.resolve(relativePath);

  if (!(await fileExists(fullPath))) {
    await createAFile(
      this.memoryRoot,
      relativePath,
      `# Daily Log ${todayDateString(now)}\n\n`
    );
  }

  return relativePath;
}
private sanitizeId(raw: string) {
  return raw.replace(/[^a-zA-Z0-9_.-]/g, "_");
}
private stmPath(threadId: string) {
  return `stm/${this.sanitizeId(threadId)}.json`;
}
private ltmPath(userId: string) {
  return `ltm/${this.sanitizeId(userId)}.md`;
}
private extractLtmCandidates(content: string) {
  const lines = content
    .split(/[\n.]+/)
    .map((line) => line.trim())
    .filter(Boolean);
  const personalSignals =
    /\b(i am|i'm|im|i have|i work|i study|i prefer|i like|i love|i hate|i need|i want|my )\b/i;
  return lines
    .filter((line) => personalSignals.test(line) && line.length <= 220)
    .slice(0, 3);
}
async upsertSTM(
  role: string,
  content: string,
  now = new Date(),
  threadId = crypto.randomUUID(),
  userId?: string
) {
  const relativePath = this.stmPath(threadId);
  const fullPath = this.resolve(relativePath);
  let items: STMEntry[] = [];
  if (await fileExists(fullPath)) {
    try {
      const raw = await readFile(this.memoryRoot, relativePath);
      const parsed = JSON.parse(raw) as STMEntry[];
      if (Array.isArray(parsed)) items = parsed;
    } catch {
      items = [];
    }
  } else {
    await createAFile(this.memoryRoot, relativePath, "[]");
  }

  items.push({
    role,
    content,
    threadId,
    userId,
    ts: now.toISOString(),
  });
  const bounded = items.slice(-60);
  await createAFile(this.memoryRoot, relativePath, JSON.stringify(bounded, null, 2));
  return relativePath;
}
async appendToLTM(
  role: string,
  content: string,
  now = new Date(),
  userId?: string
) {
  if (!userId || role !== "user") return null;
  const relativePath = this.ltmPath(userId);
  const fullPath = this.resolve(relativePath);
  if (!(await fileExists(fullPath))) {
    await createAFile(this.memoryRoot, relativePath, `# LTM for ${userId}\n\n`);
  }

  const facts = this.extractLtmCandidates(content);
  if (facts.length === 0) return relativePath;

  let existing = "";
  try {
    existing = await readFile(this.memoryRoot, relativePath);
  } catch {
    existing = "";
  }

  for (const fact of facts) {
    if (!existing.includes(fact)) {
      const chunk = `- [${todayDateString(now)} ${nowTimeString(now)}] ${fact}\n`;
      await appendAFile(this.memoryRoot, relativePath, chunk);
    }
  }
  return relativePath;
}
async getSTMContext(threadId: string, maxEntries = 14) {
  const relativePath = this.stmPath(threadId);
  const fullPath = this.resolve(relativePath);
  if (!(await fileExists(fullPath))) return "";
  try {
    const raw = await readFile(this.memoryRoot, relativePath);
    const parsed = JSON.parse(raw) as STMEntry[];
    if (!Array.isArray(parsed)) return "";
    return parsed
      .slice(-maxEntries)
      .map((item) => `${item.role}: ${item.content}`)
      .join("\n");
  } catch {
    return "";
  }
}
async getLTMContext(userId?: string, maxChars = 2200) {
  if (!userId) return "";
  const relativePath = this.ltmPath(userId);
  const fullPath = this.resolve(relativePath);
  if (!(await fileExists(fullPath))) return "";
  try {
    const raw = await readFile(this.memoryRoot, relativePath);
    if (raw.length <= maxChars) return raw;
    return raw.slice(raw.length - maxChars);
  } catch {
    return "";
  }
}
async logInteraction(
  role: string,
  content: string,
  now = new Date(),
  threadId = crypto.randomUUID(),
  userId?: string
) {
  const logPath = await this.ensureTodayLog(now);
  const chunk = `\n## [Time: ${now.toTimeString().slice(0, 8)}] Role: ${role} Thread: ${threadId}\n${content}\n`;

  await appendAFile(this.memoryRoot, logPath, chunk);
  await this.appendToMemory(role, content, now, threadId);
  await this.upsertSTM(role, content, now, threadId, userId);
  await this.appendToLTM(role, content, now, userId);

  return logPath;
}
async appendToMemory(
  role: string,
  content: string,
  now = new Date(),
  threadId = crypto.randomUUID()
) {
  const memoryPath = "MEMORY.md";
  const chunk = `\n- [${todayDateString(now)} ${nowTimeString(now)}] (${threadId}) ${role}: ${content}`;
  await appendAFile(this.memoryRoot, memoryPath, chunk);
  return memoryPath;
}
async logToArchive(role: string, content: string, now = new Date()) {
  const logPath = "archive/DAILY_LOG_ARCHIVE.md";
  const chunk = `\n## [Time: ${nowTimeString(now)}] Role: ${role}\n${content}\n`;

  await appendAFile(this.memoryRoot, logPath, chunk);

  return logPath;
}
  async readArchiveFile() {
    try {
      const data = await readFile(this.memoryRoot, "archive/DAILY_LOG_ARCHIVE.md");
      return {
        data,
        exist: true
      };
    } catch {
      return {
        exist: false
      }
  }
}

}

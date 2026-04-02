import fs from "fs";
import path from "path";
import { tool } from "@langchain/core/tools";
import { z } from "zod";
const ROOT = process.cwd();
const CHAT_HISTORY_DIR = path.join(ROOT, "public", "chat-history");

if (!fs.existsSync(CHAT_HISTORY_DIR)) {
  fs.mkdirSync(CHAT_HISTORY_DIR, { recursive: true });
}

const HISTORY_FILE = path.join(CHAT_HISTORY_DIR, "chat-history.json");
export const messageSchema = z.object({
  role: z.enum(["user", "ai"]),
  userId: z.string(),
  threadId: z.string(),
  content: z.string(),
  thinking: z.string().optional(),
  sub_agents: z
    .array(
      z.object({
        sub_agent_name: z.string(),
        content: z.string().optional(),
        loading: z.boolean().optional(),
      })
    )
    .optional(),
});
export const writeToChatHistoryTool = tool(
  async ({ messages }) => {
    try {
      let history: Array<z.infer<typeof messageSchema>> = [];
      if (fs.existsSync(HISTORY_FILE)) {
        const data = fs.readFileSync(HISTORY_FILE, "utf-8");
        history = JSON.parse(data) as Array<z.infer<typeof messageSchema>>;
      }
      history.push(...messages);

      // Save updated history
      fs.writeFileSync(
        HISTORY_FILE,
        JSON.stringify(history, null, 2),
        "utf-8"
      );

      return "Chat history written successfully.";
    } catch {
      return "Failed to chat history";
    }
  },
  {
    name: "writeToChatHistory",
    description: "Write conversation to chat-history",
    schema: z.object({
      messages: z.array(messageSchema),
    }),
  }
);
export const readChatHistoryTool = tool(
  async ({ userId, threadId }) => {
    try {
      if (!fs.existsSync(HISTORY_FILE)) {
        return "[]";
      }

      // Read memory file
      const data = fs.readFileSync(HISTORY_FILE, "utf-8");
      const history = JSON.parse(data);

      // Filter
      const filtered = (history as Array<z.infer<typeof messageSchema>>).filter((item) => {
        if (item.threadId !== threadId) return false;
        if (userId) return item.userId === userId;
        return true;
      });
      return JSON.stringify(filtered);
    } catch (error) {
      console.error("memory read error:", error);
      return "[]";
    }
  },
  {
    name: "readChatHistory",
    description: "Retrieve chat history entries for a given thread and optional user",
    schema: z.object({
      userId: z.string().optional(),
      threadId: z.string(),
    }),
  }
);

import fs from "fs";
import path from "path";
import { tool } from "@langchain/core/tools";
import { z } from "zod";
import { v4 as uuidv4 } from "uuid";
const ROOT = process.cwd();
const CHAT_HISTORY_DIR = path.join(ROOT, "public", "threads");

if (!fs.existsSync(CHAT_HISTORY_DIR)) {
    fs.mkdirSync(CHAT_HISTORY_DIR, { recursive: true });
}
const HISTORY_FOLDER=path.join(ROOT,"public","chat-history");
const THREAD_FILE=path.join(CHAT_HISTORY_DIR,"threads.json");
const HISTORY_FILE = path.join(CHAT_HISTORY_DIR, "threads.json");
export const threadSchema = z.object({
  userId: z.string(),
  threadId: z.string(),
  title: z.string(),
  active: z.boolean(),
  createdAt: z.string(),
});
export const createThreadHistoryTool = tool(
  async ({ userId, title }) => {
    try {
      let threads: any[] = [];
      if (fs.existsSync(HISTORY_FILE)) {
    const data = fs.readFileSync(HISTORY_FILE, "utf-8");
    threads = JSON.parse(data);
}
   threads = threads.map((t: any) => {
  if (t.userId === userId && t.active === true) {
    return { ...t, active: false };
  }
  return t;
});
const newThread = {
  userId,
  threadId: uuidv4(),
  title: title || "New Thread",
  active: true,
  createdAt: new Date().toISOString(),
};
threads.push(newThread);
fs.writeFileSync(
  HISTORY_FILE,
  JSON.stringify(threads, null, 2),
  "utf-8"
);


return JSON.stringify(newThread);

    } 
    catch (error) {
      console.error("❌ Create thread error:", error);
      return "Failed to create thread.";
    }
  },
  {name: "create_thread",
description:
  "Create a new thread. If an active thread exists, deactivate it and create a new one.",
schema: z.object({
  userId: z.string(),
  title: z.string().optional(),
}),
  }
);
export const readThreadTool = tool(
  async ({userId, threadId}) => {
    try {
      if (!fs.existsSync(HISTORY_FILE)) {
        return "[]";
      }
      const data = fs.readFileSync(HISTORY_FILE, "utf-8");
const threads = JSON.parse(data);

let threadFound = false;
const updatedThreads = threads.map((t: any) => {
  if (t.userId === userId) {
    if (t.threadId === threadId) {
      //threadFound = true;
      return { ...t, active: true };
    }
    return { ...t, active: false };
  }
  return t;
  if(!threadFound){
    return "Thread not found.";
  }
  // Save updated state
fs.writeFileSync(
  HISTORY_FILE,
  JSON.stringify(updatedThreads, null, 2),
  "utf-8"
);
const userThreads=updatedThreads.filter(
    (t:any)=> t.userId===userId
);
return JSON.stringify(userThreads)

});


    } catch (error) {
        console.error("read thread error:",error);
        return "[]";
    }
  },
  {
    name:"read_threads",
    description:
    "retrieve all threads for a user and activate a specific thread",
    schema:z.object({
        userId:z.string(),
        threadId:z.string(),
    }),
  }
);
export const updateThreadTitleTool = tool(
  async ({ userId, threadId, title }) => {
    try {
      if (!fs.existsSync(HISTORY_FILE)) {
        return "Thread file not found.";
      }
      const data=fs.readFileSync(HISTORY_FILE,"utf-8");
      const threads=JSON.parse(data);
      const threadIndex = threads.findIndex(
      (t: any) =>
    t.userId === userId && t.threadId === threadId
);
if (threadIndex === -1) {
    return "Thread not found.";
}
threads[threadIndex].title = title;
   fs.writeFileSync(
  HISTORY_FILE,
  JSON.stringify(threads, null, 2),
  "utf-8"
);

return "Thread title updated successfully.";


    } catch (error) {
      console.error(" Update title error:", error);
      return "Failed to update thread title.";
    }
  },
  {
  name: "update_thread_title",
   description:
  "Update the title of a specific thread using userId and threadId",
schema: z.object({
  userId: z.string(),
  threadId: z.string(),
  title: z.string(),
}),
  }


);
export const getAllThreadsByUserTool = tool  (
  async ({userId}) => {
    try {
      if (!fs.existsSync(HISTORY_FILE)) {
        fs.writeFileSync(HISTORY_FILE,"[]","utf-8");
      }

      let data = fs.readFileSync(HISTORY_FILE, "utf-8");
      let threads = JSON.parse(data);
      threads = threads.map((t: any) => {
        if (!t.threadId && t.id) {
          return { ...t, threadId: t.id };
        }
        return t;
      });

      let userThreads = threads.filter(
        (t: any) => t.userId === userId
      );

      if(userThreads.length==0)
      {
        const newThread = {
    threadId: uuidv4(),
    userId,
    title: "New Thread",
    createdAt: new Date().toISOString(),
    active: true,
};

threads.push(newThread);
fs.writeFileSync(HISTORY_FILE, JSON.stringify(threads, null, 2));
userThreads = [newThread];

        
      }
      let activeThread = userThreads.find((t:any) => t.active);
if (!activeThread) {
    activeThread = userThreads[0];
    activeThread.active = true;
    // Update in global threads array
const index = threads.findIndex((t:any) => t.threadId === activeThread!.threadId);
if (index >= 0) threads[index] = activeThread;

fs.writeFileSync(HISTORY_FILE, JSON.stringify(threads, null, 2));
}

return {
  threads: userThreads,
  redirectThreadId: activeThread.threadId,
};



    } catch (error) {
      console.error("❌ Get threads error:", error);
      return "[]";
    }
  },
  {
    name: "get_all_threads_by_user",
description:
"Return all threads belonging to a specific user without modifying their active",
schema: z.object({
  userId: z.string(),
}),

  }

);
export const generateThreadTitleTool = tool(
  async ({userId, threadId, llm}) => {
    try {
      if (!fs.existsSync(HISTORY_FILE)) {
        return false;
      }

      const historyRaw = fs.readFileSync(HISTORY_FILE, "utf-8");
      const history = JSON.parse(historyRaw);
      // Filter messages for this thread
const historyMessages = history.filter(
  (m: any) => m.userId == userId && m.threadId == threadId
);

if (historyMessages.length == 3) {
  // Take first 2 user messages only
const firstTwo = historyMessages
  .filter((m: any) => m.role === "user")
  .slice(0, 2)
  .map((m: any) => `role:${m.role} content:${m.content}`)
  .join("\n");
  if (!firstTwo) {
    return false
}

// Ask LLM to generate short title
const response = await llm.invoke([
    {role: "system",
    content: "Generate a very short (3-6 words) title summarizing this conversation. ",
}, {
    role: "user",
    content: firstTwo,
},
]);
const generatedTitle=response.content.trim();
if (fs.existsSync(THREAD_FILE)) {
    return false;
}

const threadsRaw = fs.readFileSync(THREAD_FILE, "utf-8");
const threads = JSON.parse(threadsRaw);

// Update correct thread
const updatedThreads = threads.map((t: any) => {
    if (t.threadId === threadId && t.userId === userId) {
        return { ...t, title: generatedTitle };
    }
    return t;
});
// Save updated threads
fs.writeFileSync(
  THREAD_FILE,
  JSON.stringify(updatedThreads, null, 2),
  "utf-8"
);

console.log(`Thread title to : ${generatedTitle}`);
return true;

}
return false
    } catch(error){
      console.error("title generation error", error);
      return "failed to generate thread title.";
    }
    

    },
    {
      name: "GenerateThreadTitle",
description: "Generate a short conversation title based on first two user messages and update ",
schema: z.object({
    userId: z.string(),
    threadId: z.string(),
    llm: z.any(),
}),

    }
  );




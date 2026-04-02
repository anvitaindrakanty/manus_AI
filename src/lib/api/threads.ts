import { makeHttpReq } from "@/lib/helper/makeHttpReq";
import { Thread } from "@/store/threadSlice";

export async function getThreads(userId: string): Promise<Thread[]> {
  return await makeHttpReq("GET", `threads?userId=${userId}`) as Thread[];
}

export async function getThreadsByThreadId(threadId: string): Promise<Thread[]> {
  return await makeHttpReq("GET", `threads?threadId=${threadId}`) as Thread[];
}

export async function createThread(userId: string): Promise<Thread> {
  return await makeHttpReq("POST", "threads", {
    userId,
    title: "New Chat",
  }) as Thread;
}

export async function updateThreadTitle(
  userId: string,
  threadId: string,
  title: string
): Promise<{ ok: boolean; message: string }> {
  return await makeHttpReq("PATCH", "threads", {
    userId,
    threadId,
    title,
  }) as { ok: boolean; message: string };
}
export type ChatMessage = {
  role: "ai" | "user";
  content: string;
  thinking: string;
  userId: string;
  threadId: string;
  createdAt?: string;
  sub_agents?: Array<{
    sub_agent_name: string;
    content?: string;
    loading?: boolean;
  }>;
}
export type ChatHistoryReturnType = { messages: ChatMessage[] };

export interface IFetchChatHistoryType {
  userId?: string;
  threadId: string;
}
export async function fetchChatHistory(props: IFetchChatHistoryType):Promise<ChatHistoryReturnType> {
  const { userId, threadId } = props;
  const params = new URLSearchParams({ threadId });
  if (userId) params.set("userId", userId);

  const data = await makeHttpReq(
    "GET",
    `agent/chat-history?${params.toString()}`
  );

  return data;
}

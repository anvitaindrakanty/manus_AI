import {
  ChatHistoryReturnType,
  ChatMessage,
  fetchChatHistory,
  IFetchChatHistoryType
} from "@/lib/api/threads";
import { createAsyncThunk, createSlice, PayloadAction } from "@reduxjs/toolkit";

export type RunningSubAgent = {
  sub_agent_name: string;
  content?: string;
  loading: boolean;
};

export type AgentComputerFile = {
  name: string;
  content: string;
  language: string;
  userPrompt?: string;
  createdAt?: string;
  updatedAt?: string;
};

type ChatState = {
  messages: ChatMessage[];
  runningSubAgents: RunningSubAgent[];
  aiWorkspaceOpen: boolean;
  agentComputerOpen: boolean;
  agentComputerFiles: AgentComputerFile[];
  loading: boolean;
  error: string | null;
};

const initialState: ChatState = {
  messages: [],
  runningSubAgents: [],
  aiWorkspaceOpen: false,
  agentComputerOpen: false,
  agentComputerFiles: [],
  loading: false,
  error: null,
};

export const getChatHistory = createAsyncThunk<
  ChatHistoryReturnType,
  IFetchChatHistoryType,
  { rejectValue: string }
>(
  "chat/getHistory",
  async ({ userId, threadId }, { rejectWithValue }) => {
    try {
      const res = await fetchChatHistory({ userId, threadId });
      return res;
    } catch {
      return rejectWithValue("Failed to load chat history");
    }
  }
);

const chatSlice = createSlice({
  name: "chat",
  initialState,
  reducers: {
    clearChat(state) {
      state.messages = [];
      state.agentComputerFiles = [];
    },
    setRunningSubAgents(state, action: PayloadAction<RunningSubAgent[]>) {
      state.runningSubAgents = action.payload;
    },
    clearRunningSubAgents(state) {
      state.runningSubAgents = [];
    },
    toggleAiWorkspace(state) {
      state.aiWorkspaceOpen = !state.aiWorkspaceOpen;
    },
    openAgentComputer(state, action: PayloadAction<{ name: string; language?: string }>) {
      state.agentComputerOpen = true;
      state.agentComputerFiles.push({
        name: action.payload.name,
        language: action.payload.language || "markdown",
        content: "",
      });
    },
    toggleAgentComputer(state) {
      state.agentComputerOpen = !state.agentComputerOpen;
    },
    closeAgentComputer(state) {
      state.agentComputerOpen = false;
    },
    startAgentComputerFile(
      state,
      action: PayloadAction<
        { name?: string; language?: string; userPrompt?: string; createdAt?: string } | undefined
      >
    ) {
      const nowIso = action.payload?.createdAt || new Date().toISOString();
      state.agentComputerFiles.push({
        name: action.payload?.name || `response-${state.agentComputerFiles.length + 1}.md`,
        language: action.payload?.language || "markdown",
        content: "",
        userPrompt: action.payload?.userPrompt || "",
        createdAt: nowIso,
        updatedAt: nowIso,
      });
    },
    appendToAgentComputerFile(state, action: PayloadAction<string>) {
      if (state.agentComputerFiles.length === 0) {
        const nowIso = new Date().toISOString();
        state.agentComputerFiles.push({
          name: "final-output.md",
          language: "markdown",
          content: "",
          createdAt: nowIso,
          updatedAt: nowIso,
        });
      }
      const lastIndex = state.agentComputerFiles.length - 1;
      state.agentComputerFiles[lastIndex].content += action.payload;
      state.agentComputerFiles[lastIndex].updatedAt = new Date().toISOString();
    },

    addUserAndAiPlaceholder(state, action: PayloadAction<ChatMessage>) {
      const nowIso = new Date().toISOString();
      // push user message
      state.messages.push({
        role: "user",
        content: action.payload.content,
        userId: action.payload.userId,
        threadId: action.payload.threadId,
        createdAt: nowIso,
        thinking: "",
      },
      {
      // push empty AI placeholder
      
        role: "ai",
        content: "",
        thinking: "",
        threadId: action.payload.threadId,
        userId: action.payload.userId,
        createdAt: nowIso,
      });
    },
    appendToLastMessage(state, action: PayloadAction<string>) {
  const last = state.messages[state.messages.length - 1];
  if (last?.role === "ai") {
    last.content += action.payload;
  }
},
appendToAssistantThinking(state, action: PayloadAction<string>) {
  const last = state.messages[state.messages.length - 1];
  if (last && last.role === "ai") {
    last.thinking = (last.thinking || "") + action.payload;
  }
}


  },

  extraReducers: (builder) => {
    builder
      .addCase(getChatHistory.pending, (state) => {
        state.loading = true;
        state.error = null;
      })
      .addCase(getChatHistory.fulfilled, (state, action) => {
        state.loading = false;
        state.messages = action.payload.messages;
      })
      .addCase(getChatHistory.rejected, (state, action) => {
        state.loading = false;
        state.error = action.payload ?? "unknown error";
      });
  },
});

export const {
  appendToAssistantThinking,
  appendToLastMessage,
  clearChat,
  addUserAndAiPlaceholder,
  setRunningSubAgents,
  clearRunningSubAgents,
  toggleAiWorkspace,
  openAgentComputer,
  toggleAgentComputer,
  closeAgentComputer,
  startAgentComputerFile,
  appendToAgentComputerFile,
} = chatSlice.actions;
export default chatSlice.reducer;

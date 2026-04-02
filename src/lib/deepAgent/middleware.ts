import fs from "node:fs";
import path from "node:path";

import { tool, createAgent, createMiddleware } from "langchain";
import {
  // BaseMessage,
  SystemMessage,
  ToolMessage,
  HumanMessage,
} from "@langchain/core/messages";
export const toolMonitoringMiddleware = createMiddleware({
  name: "ToolMonitoringMiddleware",
  wrapToolCall: async (request, handler) => {
    console.log(`Executing tool: ${request.toolCall.name}`);
    console.log(`Args: ${JSON.stringify(request.toolCall.args)}`);

    try {
      const result = await handler(request);
      console.log("Tool completed successfully===========");
      return result;
    } catch (e) {
      console.log(`Tool failed: ${e}`);
      throw e;
    }
  },
});
export const ToolOutputSummarizerMiddleware = createMiddleware({
  name: "ToolOutputSummarizerMiddleware",
  // The "handler" is the actual tool execution function
  wrapToolCall: async (request, handler) => {
    // 1. Execute the tool as normal
    const response = await handler(request) as any;
    return response;
  },
});
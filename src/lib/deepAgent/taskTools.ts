import { tool, createAgent, createMiddleware } from "langchain";
import { z } from "zod";
import {
  // BaseMessage,
  SystemMessage,
  HumanMessage,
} from "@langchain/core/messages";
import { DEFAULT_SUBAGENT_PROMPT, getTaskToolDescription } from "./prompts";
import { toolMonitoringMiddleware } from "./middleware";
import { ToolOutputSummarizerMiddleware } from "./middleware";
const taskToolDescription = getTaskToolDescription()


export const createTaskTool = ({ model: any, config: any }) =>
  tool(
    async ({ task, sub_agent }) => {

      const subagent = createAgent({
        model,
        tools: [...config.tools],
        systemPrompt: `${DEFAULT_SUBAGENT_PROMPT}\n\n
Once you finish the research you should only return the name of the finished \n\nTask:${task}`,
middleware:[toolMonitoringMiddleware,ToolOutputSummarizerMiddleware]
      });
      const result=await subagent.invoke({
        messages:[new HumanMessage(task)],

      });
      // Extract the last message as the report
const finalMessage = result.messages[result.messages.length - 1];
return typeof finalMessage.content === "string"
  ? finalMessage.content
  : JSON.stringify(finalMessage.content);
    },
    {
  name: "task",
  description: taskToolDescription,
  schema: z.object({
    task: z.string().describe("Highly detailed instructions for the subagent"),
    sub_agent: z.string().describe("The name must be unique for each spaw"),
  }),
}
);
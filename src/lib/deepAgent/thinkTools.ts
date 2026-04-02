import { z } from "zod/v4";

/**
 * Strategic reflection tool for research planning.
 */
export const think_tool = tool(
  async ({ reflection }, config) => {
    return `Reflection recorded: ${reflection}`;
  },
  {
    name: "think_tool",
    description: `Strategic reflection tool for research planning.
Use this tool after each search/file read to analyze results and plan next steps.
This creates a deliberate pause in the research workflow for quality and thoroughness.

When to use:
- After receiving search/grep results: What key information did I find?
- Before deciding next steps: Do I have enough to answer comprehensively?
- When assessing research gaps: What specific information am I still missing?
- Before concluding research: Can I provide a complete answer now?`,
    schema: z.object({
      reflection: z.string().describe(
        "your detailed reflection addressing: 1 ,analysis of findings, 2. gap assesment"
      ),
    }),
  }
);
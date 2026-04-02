import { ChatCerebras } from "@langchain/cerebras";
import type { LanguageModelLike } from "@langchain/core/language_models/base";

type LLMType = "cerebras";
export class LLM {
  private static instances: Partial<Record<LLMType, LanguageModelLike>> = {};

  // Private constructor
  private constructor() {}

  /**
   * Get singleton instance of a model
   * @param type "cerebras"
   * 
   */
  public static getInstance(type: LLMType = "cerebras"): LanguageModelLike {
    const existing = LLM.instances[type];
    if (existing) {
      return existing;
    }

    switch (type) {
      case "cerebras":
        if (!process.env.CEREBRAS_API_KEY) {
          throw new Error("CEREBRAS_API_KEY is not set");
        }

        const modelName = process.env.CEREBRAS_MODEL || "llama3.1-8b";
        LLM.instances[type] = new ChatCerebras({
          model: modelName,
          temperature: 0.7,
          apiKey: process.env.CEREBRAS_API_KEY,
        });
        break;
      default:
        throw new Error(`unsupported LLM types:${type}`);
    }

    return LLM.instances[type] as LanguageModelLike;
  }
}

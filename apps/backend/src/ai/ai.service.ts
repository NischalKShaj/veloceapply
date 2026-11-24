//  file to setup the ai

// importing the required modules
import { IAIProvider } from "../types/ai-provider.interface.js";

import OpenAIProvider from "./providers/openai.provider.js";
import GeminiProvider from "./providers/gemini.provider.js";

class AIService {
  private getProvider(): IAIProvider {
    const provider = process.env.AI_PROVIDER || "gemini";

    switch (provider.toLowerCase()) {
      case "openai":
        return OpenAIProvider;

      case "gemini":
        return GeminiProvider;

      default:
        throw new Error(`Unsupported AI provider: ${provider}`);
    }
  }

  async generateText(prompt: string): Promise<string> {
    if (!prompt.trim()) {
      throw new Error("Prompt cannot be empty");
    }

    const provider = this.getProvider();

    return await provider.generateText(prompt);
  }
}

export default new AIService();

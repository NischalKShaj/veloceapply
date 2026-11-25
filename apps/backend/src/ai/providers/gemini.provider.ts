// file to create the gemini provider for the resume parsing and data modeling

// importing the required modules
import { GoogleGenAI } from "@google/genai";
import { IAIProvider } from "../../types/ai-provider.interface.js";

class GeminiProvider implements IAIProvider {
  private client: GoogleGenAI | null = null;

  private getClient(): GoogleGenAI {
    if (this.client) {
      return this.client;
    }

    const apiKey = process.env.GEMINI_API_KEY;

    if (!apiKey) {
      throw new Error("GEMINI_API_KEY is not configured");
    }

    this.client = new GoogleGenAI({
      apiKey,
    });

    return this.client;
  }

  async generateText(prompt: string): Promise<string> {
    const client = this.getClient();

    const model = process.env.GEMINI_MODEL;

    if (!model) {
      throw new Error("GEMINI_MODEL is not configured");
    }

    const response = await client.interactions.create({
      model,
      input: prompt,
      generation_config: {
        thinking_level: "minimal",
      },
    });

    const generatedText = response.output_text;

    if (!generatedText) {
      throw new Error("Gemini returned an empty response");
    }

    return generatedText;
  }
}

export default new GeminiProvider();

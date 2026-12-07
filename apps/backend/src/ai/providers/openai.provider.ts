// file to create the open ai provider for the resume parsing and data modeling

// importing the required modules
import OpenAI from "openai";
import { IAIProvider } from "../../types/ai-provider.interface.js";

class OpenAIProvider implements IAIProvider {
  private client: OpenAI | null = null;

  private getClient(): OpenAI {
    if (this.client) {
      return this.client;
    }

    const apiKey = process.env.OPENAI_API_KEY;

    if (!apiKey) {
      throw new Error("OPENAI_API_KEY is not configured");
    }

    this.client = new OpenAI({
      apiKey,
    });

    return this.client;
  }

  async generateText(prompt: string): Promise<string> {
    const client = this.getClient();

    const model = process.env.OPENAI_MODEL;

    if (!model) {
      throw new Error("OPENAI_MODEL is not configured");
    }

    const response = await client.responses.create({
      model,
      input: prompt,
    });

    const generatedText = response.output_text;

    if (!generatedText) {
      throw new Error("OpenAI returned an empty response");
    }

    return generatedText;
  }

  async researchText(prompt: string): Promise<string> {
    const client = this.getClient();
    const model = process.env.OPENAI_MODEL;

    if (!model) {
      throw new Error("OPENAI_MODEL is not configured");
    }

    const response = await client.responses.create({
      model,
      input: prompt,
      tools: [{ type: "web_search_preview" }],
    });

    if (!response.output_text) {
      throw new Error("OpenAI returned an empty research response");
    }

    return response.output_text;
  }
}

export default new OpenAIProvider();

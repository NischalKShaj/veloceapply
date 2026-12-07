//  file to setup the ai

// importing the required modules
import { IAIProvider } from "../types/ai-provider.interface.js";

import OpenAIProvider from "./providers/openai.provider.js";
import GeminiProvider from "./providers/gemini.provider.js";

import { buildResumeExtractionPrompt } from "./prompts/resume-extraction.prompt.js";

import type { ResumeProfile } from "../models/resume.model.js";
import { ResumeProfileSchema } from "../validators/resume-profile.validator.js";

class AIService {
  private getProvider(providerName: string): IAIProvider {
    switch (providerName.toLowerCase()) {
      case "openai":
        return OpenAIProvider;

      case "gemini":
        return GeminiProvider;

      default:
        throw new Error(`Unsupported AI provider: ${providerName}`);
    }
  }

  private getProviderOrder(): string[] {
    const primaryProvider =
      process.env.AI_PRIMARY_PROVIDER || process.env.AI_PROVIDER || "gemini";

    const fallbackProvider = process.env.AI_FALLBACK_PROVIDER;

    const providers = [primaryProvider];

    if (
      fallbackProvider &&
      fallbackProvider.toLowerCase() !== primaryProvider.toLowerCase()
    ) {
      providers.push(fallbackProvider);
    }

    return providers;
  }

  private getTimeout(): number {
    const timeout = Number(process.env.AI_TIMEOUT_MS || 30000);

    if (!Number.isFinite(timeout) || timeout <= 0) {
      throw new Error("Invalid AI_TIMEOUT_MS configuration");
    }

    return timeout;
  }

  private async executeWithFallback<T>(
    operation: (provider: IAIProvider) => Promise<T>,
  ): Promise<T> {
    const providers = this.getProviderOrder();
    const timeout = this.getTimeout();

    const errors: string[] = [];

    for (const providerName of providers) {
      try {
        const provider = this.getProvider(providerName);

        console.log(`[AI] Trying provider: ${providerName}`);

        let timeoutId: ReturnType<typeof setTimeout> | undefined;

        try {
          const result = await Promise.race([
            operation(provider),
            new Promise<never>((_, reject) => {
              timeoutId = setTimeout(() => {
                reject(new Error(`AI provider timed out after ${timeout}ms`));
              }, timeout);
            }),
          ]);

          console.log(`[AI] Provider succeeded: ${providerName}`);

          return result;
        } finally {
          if (timeoutId) {
            clearTimeout(timeoutId);
          }
        }
      } catch (error) {
        const message =
          error instanceof Error ? error.message : "Unknown error";

        console.error(`[AI] Provider failed: ${providerName}`, message);

        errors.push(`${providerName}: ${message}`);
      }
    }

    throw new Error(`All AI providers failed. ${errors.join(" | ")}`);
  }

  async generateText(prompt: string): Promise<string> {
    if (!prompt.trim()) {
      throw new Error("Prompt cannot be empty");
    }

    return this.executeWithFallback((provider) =>
      provider.generateText(prompt),
    );
  }

  async researchText(prompt: string): Promise<string> {
    if (!prompt.trim()) {
      throw new Error("Prompt cannot be empty");
    }

    return this.executeWithFallback((provider) => {
      if (!provider.researchText) {
        throw new Error("AI provider does not support live web research");
      }
      return provider.researchText(prompt);
    });
  }

  async extractResumeProfile(resumeText: string): Promise<ResumeProfile> {
    if (!resumeText.trim()) {
      throw new Error("Resume text cannot be empty");
    }

    const prompt = buildResumeExtractionPrompt(resumeText);

    return this.executeWithFallback(async (provider) => {
      const response = await provider.generateText(prompt);

      const cleanedResponse = response
        .replace(/```json/gi, "")
        .replace(/```/g, "")
        .trim();

      let parsedResponse: unknown;

      try {
        parsedResponse = JSON.parse(cleanedResponse);
      } catch {
        throw new Error("AI returned invalid JSON");
      }

      const validationResult = ResumeProfileSchema.safeParse(parsedResponse);

      if (!validationResult.success) {
        console.error(
          "[AI] Resume profile validation failed:",
          validationResult.error.flatten(),
        );

        throw new Error("AI returned an invalid resume profile");
      }

      return validationResult.data;
    });
  }
}

export default new AIService();

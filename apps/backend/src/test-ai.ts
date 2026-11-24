import dotenv from "dotenv";
import path from "path";
import AIService from "./ai/ai.service.js";

dotenv.config();

async function testAI() {
  try {
    console.log("AI_PROVIDER:", process.env.AI_PROVIDER);
    console.log("GEMINI_MODEL:", process.env.GEMINI_MODEL);
    console.log("API key loaded:", !!process.env.GEMINI_API_KEY);

    console.log("\nSending request to AI provider...");
    console.time("AI Response Time");

    const response = await AIService.generateText(
      "Explain Node.js in exactly two sentences.",
    );

    console.timeEnd("AI Response Time");
    console.log("\nAI Response:", response);
  } catch (error) {
    console.error("\nAI Test Failed:", error);
  }
}

testAI();

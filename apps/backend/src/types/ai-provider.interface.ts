export interface IAIProvider {
  generateText(prompt: string): Promise<string>;
  researchText?(prompt: string): Promise<string>;
}

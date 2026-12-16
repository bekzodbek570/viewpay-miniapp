import { a1ClaudeChat } from "./a1.js";
import { DEEPSEEK_CHAT_MODEL, deepseekChat } from "./deepseek.js";

export async function assistantChat(options) {
  if (process.env.CLAUDE_API_KEY) {
    try {
      return await a1ClaudeChat(options);
    } catch (error) {
      if (!process.env.DEEPSEEK_API_KEY) throw error;
      console.error("[AI] A1 Claude ishlamadi; DeepSeek zaxirasi ishlatiladi:", error.message);
    }
  }

  return deepseekChat({
    ...options,
    model: options.deepseekModel || DEEPSEEK_CHAT_MODEL,
  });
}

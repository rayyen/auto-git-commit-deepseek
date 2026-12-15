/** OpenAI 相容 API 的預設清單 */
export interface ProviderPreset {
  id: string;
  /** openai：OpenAI 相容 API；anthropic：官方 Anthropic SDK；claude-code：呼叫本機 Claude Code CLI（使用訂閱） */
  kind: "openai" | "anthropic" | "claude-code";
  label: string;
  url: string;
  defaultModel: string;
  /** 是否需要 API key（本機 Ollama 不需要） */
  needsKey: boolean;
  keyHint?: string;
}

export const PROVIDERS: ProviderPreset[] = [
  { kind: "claude-code", id: "claude-code", label: "Claude Code (subscription)", url: "", defaultModel: "", needsKey: false },
  { kind: "anthropic", id: "anthropic", label: "Anthropic API (Claude)", url: "", defaultModel: "claude-opus-5-5", needsKey: true, keyHint: "platform.claude.com" },
  { kind: "openai", id: "deepseek", label: "DeepSeek", url: "https://api.deepseek.com", defaultModel: "deepseek-chat", needsKey: true, keyHint: "platform.deepseek.com" },
  { kind: "openai", id: "openai", label: "OpenAI", url: "https://api.openai.com/v1", defaultModel: "gpt-4o-mini", needsKey: true, keyHint: "platform.openai.com" },
  { kind: "openai", id: "openrouter", label: "OpenRouter", url: "https://openrouter.ai/api/v1", defaultModel: "openai/gpt-4o-mini", needsKey: true, keyHint: "openrouter.ai/keys" },
  { kind: "openai", id: "groq", label: "Groq", url: "https://api.groq.com/openai/v1", defaultModel: "llama-3.3-70b-versatile", needsKey: true, keyHint: "console.groq.com" },
  { kind: "openai", id: "gemini", label: "Google Gemini", url: "https://generativelanguage.googleapis.com/v1beta/openai/", defaultModel: "gemini-2.0-flash", needsKey: true, keyHint: "aistudio.google.com" },
  { kind: "openai", id: "qwen", label: "Qwen (DashScope)", url: "https://dashscope.aliyuncs.com/compatible-mode/v1", defaultModel: "qwen-plus", needsKey: true, keyHint: "dashscope.console.aliyun.com" },
  { kind: "openai", id: "moonshot", label: "Moonshot (Kimi)", url: "https://api.moonshot.cn/v1", defaultModel: "moonshot-v1-8k", needsKey: true, keyHint: "platform.moonshot.cn" },
  { kind: "openai", id: "ollama", label: "Ollama (local)", url: "http://localhost:11434/v1", defaultModel: "qwen2.5-coder", needsKey: false },
  { kind: "openai", id: "custom", label: "Custom (OpenAI compatible)", url: "", defaultModel: "", needsKey: true },
];

export function getProvider(id: string): ProviderPreset {
  return PROVIDERS.find((p) => p.id === id) ?? PROVIDERS.find((p) => p.id === "deepseek")!;
}

import * as vscode from "vscode";
import { AIConfig, DiffFilterOptions, GitOptions } from "../models/types";

import { getProvider, ProviderPreset } from "./providers";
import { CommitLanguage, getLanguage } from "./languages";

const DEFAULT_CONFIG = {
  temperature: 0.7,
  maxTokens: 500,
};

export class ConfigManager {
  constructor(private readonly context: vscode.ExtensionContext) {}

  getProvider(): ProviderPreset {
    const config = vscode.workspace.getConfiguration("deepseekCommit");
    return getProvider(config.get("provider", "deepseek"));
  }

  /** 每個 provider 各自保存 key；DeepSeek 沿用舊的 secret 名稱以相容既有使用者 */
  private secretName(providerId: string): string {
    return providerId === "deepseek" ? "deepSeekApiKey" : `apiKey.${providerId}`;
  }

  /** 讀取已儲存的 key，不提示輸入 */
  async getStoredApiKey(): Promise<string | undefined> {
    return this.context.secrets.get(this.secretName(this.getProvider().id));
  }

  async getApiKey(): Promise<string> {
    const provider = this.getProvider();
    if (!provider.needsKey) {
      return provider.id; // OpenAI SDK 需要非空字串
    }
    let apiKey = await this.context.secrets.get(this.secretName(provider.id));
    if (!apiKey) {
      apiKey = await this.promptForApiKey(provider);
    }
    return apiKey;
  }

  async setApiKey(reason?: string): Promise<void> {
    await this.promptForApiKey(this.getProvider(), reason);
  }

  async hasApiKey(): Promise<boolean> {
    return !!(await this.getStoredApiKey());
  }

  /**
   * 每個 provider 各自的設定值（model、url）。
   * 舊版的 deepseekCommit.model / url 是所有 provider 共用的，只在 DeepSeek 與 Custom
   * 沿用，避免像 "deepseek-chat" 被帶到 Claude Code 這類情況。
   */
  getProviderField(field: "model" | "url", providerId = this.getProvider().id): string {
    const config = vscode.workspace.getConfiguration("deepseekCommit");
    const map = config.get<Record<string, string>>(field === "model" ? "providerModels" : "providerUrls", {});
    const own = (map?.[providerId] ?? "").trim();
    if (own) {
      return own;
    }
    if (providerId === "deepseek" || providerId === "custom") {
      return config.get<string>(field, "").trim();
    }
    return "";
  }

  async setProviderField(field: "model" | "url", value: string, providerId = this.getProvider().id): Promise<void> {
    const config = vscode.workspace.getConfiguration("deepseekCommit");
    const key = field === "model" ? "providerModels" : "providerUrls";
    const map = { ...(config.get<Record<string, string>>(key, {}) ?? {}) };
    if (value.trim()) {
      map[providerId] = value.trim();
    } else {
      delete map[providerId];
    }
    await config.update(key, map, vscode.ConfigurationTarget.Global);
  }

  async clearApiKey(): Promise<string> {
    const provider = this.getProvider();
    await this.context.secrets.delete(this.secretName(provider.id));
    return provider.label;
  }

  async getAIConfig(): Promise<AIConfig> {
    const config = vscode.workspace.getConfiguration("deepseekCommit");
    const provider = this.getProvider();
    const url = this.getProviderField("url") || provider.url;
    const model = this.getProviderField("model") || provider.defaultModel;
    if (provider.kind === "openai" && !url) {
      throw new Error(`請在 commit 面板的 AI 設定填入 ${provider.label} 的 Base URL`);
    }
    // Claude Code 留空 model 代表使用 CLI 自己的預設模型
    if (provider.kind !== "claude-code" && !model) {
      throw new Error(`請在 commit 面板的 AI 設定填入 ${provider.label} 的 Model`);
    }
    return {
      kind: provider.kind,
      url,
      model,
      temperature: config.get("temperature", DEFAULT_CONFIG.temperature),
      maxTokens: config.get("maxTokens", DEFAULT_CONFIG.maxTokens),
    };
  }

  /** 由外部設定，用來把等待輸入 key 等狀態寫進 output channel */
  log?: (line: string) => void;

  private async promptForApiKey(provider: ProviderPreset, reason?: string): Promise<string> {
    this.log?.(
      `${reason ? reason + "。" : ""}Waiting for ${provider.label} API key — check the input box at the top of the VS Code window`
    );
    const apiKey = await vscode.window.showInputBox({
      title: reason,
      prompt: `Enter your ${provider.label} API key${provider.keyHint ? ` (${provider.keyHint})` : ""}`,
      password: true,
      ignoreFocusOut: true,
    });

    if (!apiKey) {
      throw new Error("API key required");
    }

    await this.context.secrets.store(this.secretName(provider.id), apiKey);
    return apiKey;
  }

  getLanguage(): CommitLanguage {
    return getLanguage(vscode.workspace.getConfiguration("deepseekCommit").get<string>("language", "en"));
  }

  getCommitStyle(): string {
    return vscode.workspace.getConfiguration("deepseekCommit").get("commitStyle", "conventional");
  }

  async getDiffFilterOptions(): Promise<DiffFilterOptions> {
    const config = vscode.workspace.getConfiguration("deepseekCommit");
    return {
      excludeFiles: config.get<string[]>("excludeFiles", []),
      excludePatterns: this.parsePatterns(
        config.get<string[]>("excludePatterns", [])
      ),
      forceTruncat: config.get("forceTruncat", true)
    };
  }
  
  async getGitOptions(): Promise<GitOptions> {
    const config = vscode.workspace.getConfiguration("deepseekCommit");
    return {
      autoPush: config.get("autoPush", true),
      autoAdd: config.get("autoAdd", true),
      maxPossibleToken: config.get("maxPossibleToken", 32768),
      chineseRatio: config.get("chineseRatio", 0.6),
      englishRatio: config.get("englishRatio", 0.3),
      safetyMargin: config.get("safetyMargin", 0.9)
    };
  }

  getCustomPrompt(): string {
    const config = vscode.workspace.getConfiguration("deepseekCommit");
    return config.get("customPrompt", "");
  }

  private parsePatterns(patterns: string[]): RegExp[] {
    return patterns.map(pattern => {
      try {
        // 将用户输入的字符串转换为正则表达式
        // 示例输入："test.*" → /test.*/
        return new RegExp(pattern.trim());
      } catch (error) {
        vscode.window.showErrorMessage(`无效的正则表达式模式: ${pattern}`);
        return /$^/; // 返回不匹配任何内容的正则表达式
      }
    });
  }
}
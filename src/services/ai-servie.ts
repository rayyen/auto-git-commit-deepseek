import * as vscode from "vscode";
import * as os from "os";
import { spawn } from "child_process";
import OpenAI from "openai";
import Anthropic from "@anthropic-ai/sdk";
import { extractCommitMessage } from "../libs/utils";
import { AIConfig } from "../models/types";
import { ConfigManager } from "../libs/config";

export class AIService {
  constructor(private configManager: ConfigManager, private config: AIConfig) {}

  async generateCommitMessage(question: string): Promise<string> {
    let raw: string;
    switch (this.config.kind) {
      case "anthropic":
        raw = await this.viaAnthropic(question);
        break;
      case "claude-code":
        raw = await this.viaClaudeCode(question);
        break;
      default:
        raw = await this.viaOpenAI(question);
    }
    const message = extractCommitMessage(raw);
    if (!message) {
      throw new Error("AI returned an empty commit message");
    }
    return message;
  }

  // ------------------------------------------------------------ OpenAI 相容 API
  private async viaOpenAI(question: string): Promise<string> {
    const openai = new OpenAI({
      baseURL: this.config.url,
      apiKey: await this.configManager.getApiKey(),
    });

    const response = await openai.chat.completions.create({
      model: this.config.model,
      temperature: this.config.temperature,
      max_tokens: this.config.maxTokens,
      messages: [{ role: "system", content: question }],
    });

    return response.choices[0].message.content ?? "";
  }

  // ------------------------------------------------------------ Anthropic 官方 SDK
  private async viaAnthropic(question: string, retried = false): Promise<string> {
    // 有存 key 就用；沒有則交給 SDK 的預設憑證解析
    // （ANTHROPIC_API_KEY 環境變數或 `ant auth login` 的設定檔），失敗時再提示輸入
    const stored = await this.configManager.getStoredApiKey();
    let client: Anthropic;
    try {
      client = stored ? new Anthropic({ apiKey: stored }) : new Anthropic();
    } catch {
      if (retried) {
        throw new Error("Anthropic API key required");
      }
      await this.configManager.setApiKey();
      return this.viaAnthropic(question, true);
    }

    let response: Anthropic.Beta.BetaMessage;
    try {
      response = await client.beta.messages.create({
        model: this.config.model,
        // 新模型 thinking 預設開啟，留足空間避免回覆被截斷
        max_tokens: 16000,
        // 寫 commit message 是簡單任務，用低 effort 節省 token 與時間
        output_config: { effort: "low" },
        // 若模型拒答，由伺服器自動改用合適的備援模型
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        messages: [{ role: "user", content: question }],
      });
    } catch (error) {
      if (error instanceof Anthropic.AuthenticationError && !retried) {
        await this.configManager.setApiKey();
        return this.viaAnthropic(question, true);
      }
      if (error instanceof Anthropic.RateLimitError) {
        throw new Error("Anthropic API rate limited — please retry later");
      }
      if (error instanceof Anthropic.APIError) {
        throw new Error(`Anthropic API error ${error.status ?? ""}: ${error.message}`);
      }
      throw error;
    }

    if (response.stop_reason === "refusal") {
      throw new Error("Claude declined to generate a message for this diff");
    }
    return response.content
      .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
      .map((b) => b.text)
      .join("");
  }

  // ------------------------------------------------------------ Claude Code CLI（訂閱）
  private viaClaudeCode(question: string): Promise<string> {
    const cfg = vscode.workspace.getConfiguration("deepseekCommit");
    const command = cfg.get<string>("claudeCodePath", "").trim() || "claude";
    const args = ["-p", "--output-format", "text"];
    if (this.config.model) {
      args.push("--model", this.config.model);
    }

    // 移除 API key 環境變數，確保 CLI 使用訂閱登入而不是改走 API 計費
    const env = { ...process.env };
    delete env.ANTHROPIC_API_KEY;
    delete env.ANTHROPIC_AUTH_TOKEN;

    return new Promise((resolve, reject) => {
      const isWin = process.platform === "win32";
      const cmd = isWin && /\s/.test(command) && !command.startsWith('"') ? `"${command}"` : command;
      const child = spawn(cmd, args, {
        // 在暫存目錄執行，避免 CLI 讀入專案的 CLAUDE.md 等額外內容
        cwd: os.tmpdir(),
        env,
        // Windows 上 npm 安裝的 claude 是 .cmd，需要 shell 才能執行
        shell: process.platform === "win32",
        windowsHide: true,
      });

      let stdout = "";
      let stderr = "";
      const timer = setTimeout(() => {
        child.kill();
        reject(new Error("Claude Code timed out after 180s"));
      }, 180_000);

      child.stdout.on("data", (d) => (stdout += d.toString()));
      child.stderr.on("data", (d) => (stderr += d.toString()));
      child.on("error", (err: NodeJS.ErrnoException) => {
        clearTimeout(timer);
        reject(
          new Error(
            err.code === "ENOENT"
              ? `找不到 Claude Code CLI（${command}）。請先安裝並執行 claude 登入訂閱帳號，或在設定 deepseekCommit.claudeCodePath 指定路徑。`
              : `Claude Code failed to start: ${err.message}`
          )
        );
      });
      child.on("close", (code) => {
        clearTimeout(timer);
        if (code === 0 && stdout.trim()) {
          resolve(stdout);
        } else {
          const detail = (stderr || stdout).trim();
          // cmd 的「找不到指令」訊息依系統語系編碼，可能無法正確解碼，改以指令名稱判斷
          const notFound = isWin && !stdout.trim() && detail.startsWith(`'${command}'`);
          reject(
            new Error(
              notFound
                ? `找不到 Claude Code CLI（${command}）。請先安裝並登入，或設定 deepseekCommit.claudeCodePath。`
                : `Claude Code exited with code ${code}${detail ? `: ${detail.slice(0, 500)}` : ""}`
            )
          );
        }
      });

      // prompt 走 stdin，避免 diff 內容經過 shell 參數解析
      child.stdin.end(question);
    });
  }
}

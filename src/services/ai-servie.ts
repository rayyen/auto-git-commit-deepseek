import * as vscode from "vscode";
import * as os from "os";
import { spawn } from "child_process";
import OpenAI from "openai";
import Anthropic from "@anthropic-ai/sdk";
import { extractCommitMessage } from "../libs/utils";
import { AIConfig } from "../models/types";
import { ConfigManager } from "../libs/config";
import { resolveClaudeCli } from "../libs/claude-cli";

export class AIService {
  private signal?: AbortSignal;

  constructor(private configManager: ConfigManager, private config: AIConfig) {}

  /** 單次請求等待上限（毫秒），可由 deepseekCommit.requestTimeout（秒）設定 */
  private get timeoutMs(): number {
    const seconds = vscode.workspace.getConfiguration("deepseekCommit").get<number>("requestTimeout", 60);
    return Math.max(5, seconds || 60) * 1000;
  }

  private timeoutError(): Error {
    return new Error(
      `${this.configManager.getProvider().label} did not reply within ${this.timeoutMs / 1000}s ` +
        "(the service may be busy). Try again, raise deepseekCommit.requestTimeout, or switch provider."
    );
  }

  async generateCommitMessage(question: string, signal?: AbortSignal): Promise<string> {
    this.signal = signal;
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
  private async viaOpenAI(question: string, retried = false): Promise<string> {
    const openai = new OpenAI({
      baseURL: this.config.url,
      apiKey: await this.configManager.getApiKey(),
      // SDK 預設每次等 10 分鐘並重試 2 次；服務忙碌時會看起來像卡住
      timeout: this.timeoutMs,
      maxRetries: 1,
    });

    try {
      const response = await openai.chat.completions.create({
        model: this.config.model,
        temperature: this.config.temperature,
        max_tokens: this.config.maxTokens,
        messages: [{ role: "system", content: question }],
      }, { signal: this.signal });
      return response.choices[0].message.content ?? "";
    } catch (error) {
      if (error instanceof OpenAI.APIUserAbortError) {
        throw new Error("Cancelled");
      }
      if (error instanceof OpenAI.APIConnectionTimeoutError) {
        throw this.timeoutError();
      }
      // key 無效或過期時，請使用者重新輸入並重試一次，不必手動找 Set API Key 指令
      if (
        error instanceof OpenAI.AuthenticationError &&
        !retried &&
        this.configManager.getProvider().needsKey
      ) {
        const label = this.configManager.getProvider().label;
        await this.configManager.setApiKey(`${label} API key 無效或已過期，請重新輸入`);
        return this.viaOpenAI(question, true);
      }
      throw error;
    }
  }

  // ------------------------------------------------------------ Anthropic 官方 SDK
  private async viaAnthropic(question: string, retried = false): Promise<string> {
    // 有存 key 就用；沒有則交給 SDK 的預設憑證解析
    // （ANTHROPIC_API_KEY 環境變數或 `ant auth login` 的設定檔），失敗時再提示輸入
    const stored = await this.configManager.getStoredApiKey();
    let client: Anthropic;
    try {
      const options = { timeout: this.timeoutMs, maxRetries: 1 };
      client = stored ? new Anthropic({ apiKey: stored, ...options }) : new Anthropic(options);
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
      }, { signal: this.signal });
    } catch (error) {
      if (error instanceof Anthropic.APIUserAbortError) {
        throw new Error("Cancelled");
      }
      if (error instanceof Anthropic.APIConnectionTimeoutError) {
        throw this.timeoutError();
      }
      if (error instanceof Anthropic.AuthenticationError && !retried) {
        await this.configManager.setApiKey("Anthropic API key 無效或已過期，請重新輸入");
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
    // 設定值優先，否則自動偵測 PATH 與常見安裝位置（例如 ~/.local/bin/claude.exe）
    const command = resolveClaudeCli() ?? "claude";
    const args = ["-p", "--output-format", "text"];
    if (this.config.model) {
      // Windows 需經由 shell 執行，模型名稱只允許安全字元，避免被當成指令解析
      if (!/^[\w.:\-\[\]\/]+$/.test(this.config.model)) {
        return Promise.reject(new Error(`Invalid model name for Claude Code: ${this.config.model}`));
      }
      args.push("--model", this.config.model);
    }

    // 移除 API key 環境變數，確保 CLI 使用訂閱登入而不是改走 API 計費
    const env = { ...process.env };
    delete env.ANTHROPIC_API_KEY;
    delete env.ANTHROPIC_AUTH_TOKEN;

    return new Promise((resolve, reject) => {
      const isWin = process.platform === "win32";
      const quoted = /\s/.test(command) && !command.startsWith('"') ? `"${command}"` : command;
      const options = {
        // 在暫存目錄執行，避免 CLI 讀入專案的 CLAUDE.md 等額外內容
        cwd: os.tmpdir(),
        env,
        windowsHide: true,
      };
      // Windows 上 npm 安裝的 claude 是 .cmd，需要 shell 才能執行。
      // 以完整指令字串交給 shell（參數皆為固定值或已驗證的模型名稱），
      // 避免 Node 對「shell: true 搭配 args 陣列」發出 DEP0190 警告
      const child = isWin
        ? spawn([quoted, ...args].join(" "), { ...options, shell: true })
        : spawn(command, args, options);

      let stdout = "";
      let stderr = "";
      const timer = setTimeout(() => {
        child.kill();
        reject(this.timeoutError());
      }, Math.max(this.timeoutMs, 120_000)); // CLI 啟動本身需要時間，至少等 2 分鐘
      this.signal?.addEventListener("abort", () => {
        clearTimeout(timer);
        child.kill();
        reject(new Error("Cancelled"));
      });

      child.stdout.on("data", (d) => (stdout += d.toString()));
      child.stderr.on("data", (d) => (stderr += d.toString()));
      child.on("error", (err: NodeJS.ErrnoException) => {
        clearTimeout(timer);
        reject(
          new Error(
            err.code === "ENOENT"
              ? `找不到 Claude Code CLI（${command}）。請先安裝並執行 claude 登入訂閱帳號，或執行「AI Commit: Select AI Provider」重新選擇 Claude Code 並指定執行檔。`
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
                ? `找不到 Claude Code CLI（${command}）。請先安裝並登入，或執行「AI Commit: Select AI Provider」重新選擇 Claude Code 並指定執行檔。`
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

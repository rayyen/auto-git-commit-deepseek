import * as vscode from "vscode";
import { ConfigManager } from "./config";
import { DiffProcessor } from "./diff";
import { buildPrompt, handleError } from "./utils";
import { AIService } from "../services/ai-servie";
import { GitService } from "../services/git-servie";
import { TextService } from "../services/text-service";
import { Repository } from "../models/git";
import { PROVIDERS } from "./providers";
import { COMMIT_STYLES } from "./styles";
import { ensureClaudeCli } from "./claude-cli";

export interface CommitGenerator {
  configManager: ConfigManager;
  /** 依暫存區 diff 產生 commit message（不 commit） */
  generate(signal?: AbortSignal): Promise<{ repo: Repository; message: string }>;
  outputChannel: vscode.OutputChannel;
  gitService: GitService;
}

export function createCommitGenerator(configManager: ConfigManager): CommitGenerator {
  const gitService = new GitService();
  const outputChannel = vscode.window.createOutputChannel("DeepSeek Commit");
  const statusBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
  configManager.log = (line) => outputChannel.appendLine(line);

  const generate = async (signal?: AbortSignal) => {
    const [aiConfig, filterOptions, gitOptions] = await Promise.all([
      configManager.getAIConfig(),
      configManager.getDiffFilterOptions(),
      configManager.getGitOptions(),
    ]);

    const processor = new TextService();
    // 時實更新狀態
    const updateStatus = (text: string) => {
      const tokens = processor.estimateTokens(text, gitOptions);
      statusBar.text = `Tokens: ${tokens}/${gitOptions.maxPossibleToken}`;
      statusBar.color = tokens > gitOptions.maxPossibleToken ? "#ff0000" : "#00ff00";
      statusBar.show();
    };

    const repo = await gitService.getRepository();
    const rawDiff = await gitService.getStagedDiff(repo, gitOptions);
    let processedDiff = DiffProcessor.process(rawDiff, filterOptions);

    if (processedDiff === "") {
      throw new Error("Nothing to commit, try git add . ?");
    }
    if (filterOptions.forceTruncat) {
      updateStatus(processedDiff);
      processedDiff = processor.smartTruncate(processedDiff, gitOptions);
    }

    const language = vscode.workspace
      .getConfiguration("deepseekCommit")
      .get("language", vscode.env.language);

    const customPrompt = configManager.getCustomPrompt();
    const aiService = new AIService(configManager, aiConfig);
    const commitQuestion = buildPrompt(
      processedDiff,
      language,
      customPrompt,
      configManager.getCommitStyle()
    );
    outputChannel.appendLine(`built question: ${commitQuestion}`);
    outputChannel.show(true);

    const provider = configManager.getProvider();
    const started = Date.now();
    const seconds = () => ((Date.now() - started) / 1000).toFixed(1);
    outputChannel.appendLine(
      `[${new Date().toLocaleTimeString()}] Requesting ${provider.label} (${aiConfig.model || "default model"})...`
    );
    try {
      const message = await aiService.generateCommitMessage(commitQuestion, signal);
      outputChannel.appendLine(`Generated in ${seconds()}s:\n${message}`);
      return { repo, message };
    } catch (error) {
      outputChannel.appendLine(`Request failed after ${seconds()}s`);
      throw error;
    }
  };

  return { generate, outputChannel, gitService, configManager };
}

export function registerCommands(
  context: vscode.ExtensionContext,
  generator: CommitGenerator
) {
  const { gitService, outputChannel } = generator;

  context.subscriptions.push(
    outputChannel,
    vscode.commands.registerCommand("deepseek.generateCommit", async () => {
      try {
        const { repo, message } = await generator.generate();
        await gitService.commitAndPush(repo, message);
        outputChannel.appendLine(`Successfully committed: ${message}`);
        outputChannel.show();
        vscode.window.showInformationMessage(`Successfully committed: ${message}`);
      } catch (error) {
        const result = handleError(error);
        outputChannel.appendLine(`Error: ${result.error}`);
        vscode.window.showErrorMessage(result.error!);
      }
    }),

    vscode.commands.registerCommand("deepseek.clearApiKey", async () => {
      const label = await generator.configManager.clearApiKey();
      vscode.window.showInformationMessage(`${label} API key cleared successfully`);
    }),

    vscode.commands.registerCommand("deepseek.setApiKey", async () => {
      try {
        await generator.configManager.setApiKey();
        vscode.window.showInformationMessage("API key saved");
      } catch (error) {
        vscode.window.showErrorMessage(handleError(error).error!);
      }
    }),

    vscode.commands.registerCommand("deepseek.selectProvider", async () => {
      const current = generator.configManager.getProvider().id;
      const pick = await vscode.window.showQuickPick(
        PROVIDERS.map((p) => ({
          label: p.label,
          description: p.defaultModel || "set url / model in settings",
          detail: p.url || undefined,
          picked: p.id === current,
          id: p.id,
        })),
        { title: "Select AI Provider (OpenAI compatible)", placeHolder: `Current: ${current}` }
      );
      if (!pick) {
        return;
      }
      const config = vscode.workspace.getConfiguration("deepseekCommit");
      // 選 Claude Code 時先確認找得到 CLI，找不到就請使用者指定；取消則不切換
      if (pick.id === "claude-code" && !(await ensureClaudeCli())) {
        return;
      }
      await config.update("provider", pick.id, vscode.ConfigurationTarget.Global);
      // 換 provider 時清掉自訂 url / model，改用該 provider 預設
      if (pick.id !== "custom") {
        await config.update("url", undefined, vscode.ConfigurationTarget.Global);
        await config.update("model", undefined, vscode.ConfigurationTarget.Global);
      }
      const model = await vscode.window.showInputBox({
        title: `${pick.label} model`,
        prompt: "Model name (leave as is to use the default)",
        value: PROVIDERS.find((p) => p.id === pick.id)?.defaultModel ?? "",
        placeHolder: pick.id === "claude-code" ? "e.g. sonnet, haiku, opus (empty = CLI default)" : undefined,
        ignoreFocusOut: true,
      });
      if (model !== undefined && model !== PROVIDERS.find((p) => p.id === pick.id)?.defaultModel) {
        await config.update("model", model, vscode.ConfigurationTarget.Global);
      }
      if (pick.id === "custom" && !config.get<string>("url")) {
        await vscode.commands.executeCommand("workbench.action.openSettings", "deepseekCommit.url");
      }
    }),

    vscode.commands.registerCommand("deepseek.selectCommitStyle", async () => {
      const current = generator.configManager.getCommitStyle();
      const pick = await vscode.window.showQuickPick(
        COMMIT_STYLES.map((s) => ({
          label: s.label,
          description: s.description,
          detail: s.example.split("\n")[0],
          picked: s.id === current,
          id: s.id,
        })),
        { title: "Select Commit Message Style", placeHolder: `Current: ${current}` }
      );
      if (pick) {
        await vscode.workspace
          .getConfiguration("deepseekCommit")
          .update("commitStyle", pick.id, vscode.ConfigurationTarget.Global);
      }
    })
  );
}

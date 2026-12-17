import * as vscode from "vscode";
import * as path from "path";
import { API, Change, Repository } from "../models/git";
import { CommitGenerator } from "../libs/command";
import { handleError } from "../libs/utils";
import { COMMIT_STYLES, getCommitStyle } from "../libs/styles";
import { PROVIDERS } from "../libs/providers";
import { browseClaudeCli, ensureClaudeCli, findClaudeCli } from "../libs/claude-cli";

// Status 是 git.d.ts 中的 const enum，這裡以數值對應，避免打包時參照不到
const STATUS: Record<number, { letter: string; text: string; kind: string }> = {
  0: { letter: "M", text: "Modified", kind: "modified" },
  1: { letter: "A", text: "Added", kind: "added" },
  2: { letter: "D", text: "Deleted", kind: "deleted" },
  3: { letter: "R", text: "Renamed", kind: "renamed" },
  4: { letter: "C", text: "Copied", kind: "added" },
  5: { letter: "M", text: "Modified", kind: "modified" },
  6: { letter: "D", text: "Deleted", kind: "deleted" },
  7: { letter: "U", text: "Untracked", kind: "untracked" },
  8: { letter: "I", text: "Ignored", kind: "ignored" },
  9: { letter: "A", text: "Intent to add", kind: "added" },
  10: { letter: "R", text: "Intent to rename", kind: "renamed" },
  11: { letter: "T", text: "Type changed", kind: "modified" },
};
const CONFLICT = { letter: "!", text: "Conflict", kind: "conflict" };

type Group = "merge" | "staged" | "changes";

interface FileEntry {
  uri: string;
  name: string;
  dir: string;
  letter: string;
  kind: string;
  text: string;
}

type InMsg =
  | { type: "ready" }
  | { type: "generate" }
  | { type: "commit"; message: string; mode: "default" | "push" | "noPush" | "amend" | "pullGeneratePush" }
  | { type: "messageChanged"; message: string }
  | { type: "stage" | "unstage" | "open" | "diff"; uri: string; group: Group }
  | { type: "stageAll" | "unstageAll" | "selectProvider" | "selectStyle" | "selectLanguage" }
  | { type: "setProvider" | "setStyle"; id: string }
  | { type: "setField"; field: "model" | "url" | "cliPath"; value: string }
  | { type: "setKey" | "clearKey" | "browseCli" }
  | { type: "refresh" };

export class SourceControlViewProvider implements vscode.WebviewViewProvider, vscode.Disposable {
  static readonly viewId = "deepseekCommit.changes";

  private view?: vscode.WebviewView;
  private api?: API;
  private busy = false;
  private readonly disposables: vscode.Disposable[] = [];
  private readonly repoListeners = new Map<Repository, vscode.Disposable>();

  constructor(
    private readonly extensionUri: vscode.Uri,
    private readonly generator: CommitGenerator
  ) {
    const exports = vscode.extensions.getExtension("vscode.git")?.exports;
    if (exports) {
      this.api = exports.getAPI(1) as API;
      this.api.repositories.forEach((r) => this.watch(r));
      this.disposables.push(
        vscode.workspace.onDidChangeConfiguration((e) => {
          if (e.affectsConfiguration("deepseekCommit")) {
            void this.postSettings();
          }
        })
      );
      this.disposables.push(
        this.api.onDidOpenRepository((r) => {
          this.watch(r);
          this.postState();
        }),
        this.api.onDidCloseRepository((r) => {
          this.repoListeners.get(r)?.dispose();
          this.repoListeners.delete(r);
          this.postState();
        })
      );
    }
  }

  private get repo(): Repository | undefined {
    return this.api?.repositories[0];
  }

  private watch(repo: Repository) {
    if (!this.repoListeners.has(repo)) {
      this.repoListeners.set(repo, repo.state.onDidChange(() => this.postState()));
    }
  }

  resolveWebviewView(view: vscode.WebviewView) {
    this.view = view;
    view.webview.options = { enableScripts: true, localResourceRoots: [this.extensionUri] };
    view.webview.html = this.html(view.webview);
    view.webview.onDidReceiveMessage((m: InMsg) => this.onMessage(m), undefined, this.disposables);
    view.onDidChangeVisibility(() => view.visible && this.postState(), undefined, this.disposables);
  }

  /** 由標題列 ✨ 按鈕觸發 */
  generate() {
    return this.onMessage({ type: "generate" });
  }

  refresh() {
    return this.onMessage({ type: "refresh" });
  }

  // ---------------------------------------------------------------- state

  private workingChanges(repo: Repository): Change[] {
    // 依 git.untrackedChanges 設定，未追蹤檔可能放在另一個陣列；合併並去重
    const seen = new Set<string>();
    return [...repo.state.workingTreeChanges, ...repo.state.untrackedChanges].filter((c) => {
      const k = c.uri.toString();
      return seen.has(k) ? false : (seen.add(k), true);
    });
  }

  private toEntries(repo: Repository, changes: Change[]): FileEntry[] {
    return [...changes]
      .sort((a, b) => a.uri.fsPath.localeCompare(b.uri.fsPath))
      .map((c) => {
        const s = STATUS[c.status] ?? CONFLICT;
        const rel = path.relative(repo.rootUri.fsPath, c.uri.fsPath);
        const dir = path.dirname(rel);
        return {
          uri: c.uri.toString(),
          name: path.basename(rel),
          dir: dir === "." ? "" : dir.replace(/\\/g, "/"),
          letter: s.letter,
          kind: s.kind,
          text: s.text,
        };
      });
  }

  private postState() {
    if (!this.view) {
      return;
    }
    const repo = this.repo;
    const state = repo
      ? {
          hasRepo: true,
          branch: repo.state.HEAD?.name ?? repo.state.HEAD?.commit?.slice(0, 7) ?? "",
          inputBox: repo.inputBox.value,
          merge: this.toEntries(repo, repo.state.mergeChanges),
          staged: this.toEntries(repo, repo.state.indexChanges),
          changes: this.toEntries(repo, this.workingChanges(repo)),
        }
      : { hasRepo: false };
    const count = repo
      ? repo.state.indexChanges.length + this.workingChanges(repo).length + repo.state.mergeChanges.length
      : 0;
    this.view.badge = count ? { value: count, tooltip: `${count} pending change(s)` } : undefined;
    this.view.webview.postMessage({ type: "state", state, busy: this.busy });
  }

  /** AI 設定區的內容；只在載入、設定變更或 key 變更時送出，避免打字時被重繪 */
  private async postSettings() {
    if (!this.view) {
      return;
    }
    const cm = this.generator.configManager;
    const provider = cm.getProvider();
    const cfg = vscode.workspace.getConfiguration("deepseekCommit");
    const model = cm.getProviderField("model");
    const promptText = cfg.get<string>("customPrompt", "").trim();
    const customPrompt = !!promptText;
    const style = getCommitStyle(cm.getCommitStyle());
    const settings = {
      providers: PROVIDERS.map((p) => ({ id: p.id, label: p.label, kind: p.kind })),
      provider: {
        id: provider.id,
        label: provider.label,
        kind: provider.kind,
        needsKey: provider.needsKey,
        defaultModel: provider.defaultModel,
        defaultUrl: provider.url,
      },
      model,
      url: cm.getProviderField("url"),
      hasKey: provider.needsKey ? await cm.hasApiKey() : false,
      cliPath: provider.kind === "claude-code" ? cfg.get<string>("claudeCodePath", "").trim() : "",
      cliDetected: provider.kind === "claude-code" ? findClaudeCli() ?? "" : "",
      style: cm.getCommitStyle(),
      styles: COMMIT_STYLES.map((s) => ({ id: s.id, label: s.label, description: s.description })),
      customPrompt,
      autoPush: cfg.get<boolean>("autoPush", true),
      summary: {
        provider: provider.label,
        model: model || provider.defaultModel || "default model",
        style: customPrompt ? "Custom prompt" : style.label,
        language: cm.getLanguage().label,
        languageHint:
          customPrompt && !promptText.includes("{{language}}")
            ? "customPrompt 沒有使用 {{language}}，語言設定不會套用"
            : "Commit 訊息的語言，點擊切換",
        styleExample: customPrompt ? "" : style.example.split("\n")[0],
        styleHint: customPrompt
          ? "使用 deepseekCommit.customPrompt，風格設定不會套用。點擊開啟設定"
          : `${style.description}\n\n${style.example}\n\n點擊切換風格`,
      },
    };
    this.view.webview.postMessage({ type: "settings", settings });
  }

  private setBusy(busy: boolean, what?: string) {
    this.busy = busy;
    this.view?.webview.postMessage({ type: "busy", busy, what });
  }

  // ---------------------------------------------------------------- actions

  /** 產生訊息並填入面板與 SCM 輸入框；失敗或取消時丟出錯誤 */
  private async generateMessage(): Promise<string> {
    // 在面板頂端顯示進度條，讓使用者知道正在等待 AI 回覆
    // 通知列顯示進度並可取消；面板頂端也同步顯示進度條
    const { repo: r, message } = await vscode.window.withProgress(
      { location: { viewId: SourceControlViewProvider.viewId } },
      () =>
        vscode.window.withProgress(
          {
            location: vscode.ProgressLocation.Notification,
            title: `Generating commit message with ${this.generator.configManager.getProvider().label}…`,
            cancellable: true,
          },
          (_progress, token) => {
            const controller = new AbortController();
            token.onCancellationRequested(() => controller.abort());
            return this.generator.generate(controller.signal);
          }
        )
    );
    r.inputBox.value = message;
    const delivered = await this.view?.webview.postMessage({ type: "message", message });
    if (!delivered) {
      this.generator.outputChannel.appendLine("Commit message panel was not ready; message kept in the Source Control input box");
    }
    return message;
  }

  private async onMessage(m: InMsg) {
    const repo = this.repo;
    try {
      switch (m.type) {
        case "setProvider": {
          // 選 Claude Code 時先確認找得到 CLI；取消則維持原設定並重繪
          if (m.id === "claude-code" && !(await ensureClaudeCli())) {
            await this.postSettings();
            return;
          }
          await vscode.workspace
            .getConfiguration("deepseekCommit")
            .update("provider", m.id, vscode.ConfigurationTarget.Global);
          return;
        }
        case "setStyle":
          await vscode.workspace
            .getConfiguration("deepseekCommit")
            .update("commitStyle", m.id, vscode.ConfigurationTarget.Global);
          return;
        case "setField":
          if (m.field === "cliPath") {
            await vscode.workspace
              .getConfiguration("deepseekCommit")
              .update("claudeCodePath", m.value.trim() || undefined, vscode.ConfigurationTarget.Global);
          } else {
            await this.generator.configManager.setProviderField(m.field, m.value);
          }
          return;
        case "setKey":
          await this.generator.configManager.setApiKey();
          await this.postSettings();
          return;
        case "clearKey":
          await this.generator.configManager.clearApiKey();
          await this.postSettings();
          return;
        case "browseCli":
          await browseClaudeCli();
          return;

        case "ready":
          await this.postSettings();
          this.postState();
          return;
        case "refresh":
          if (m.type === "refresh" && repo) {
            await repo.status();
          }
          this.postState();
          return;

        case "messageChanged":
          if (repo) {
            repo.inputBox.value = m.message;
          }
          return;

        case "generate": {
          if (this.busy) {
            return;
          }
          this.setBusy(true, "generate");
          try {
            await this.generateMessage();
          } finally {
            this.setBusy(false);
          }
          return;
        }

        case "commit": {
          if (this.busy || !repo) {
            return;
          }
          const fullFlow = m.mode === "pullGeneratePush";
          let message = m.message.trim();
          if (!message && !fullFlow) {
            vscode.window.showWarningMessage("請先輸入或產生 commit message");
            return;
          }
          this.setBusy(true, fullFlow ? "pull" : "commit");
          try {
            if (fullFlow) {
              // pull、產生訊息失敗或取消時都會丟出錯誤，不會繼續 commit
              await vscode.window.withProgress(
                { location: { viewId: SourceControlViewProvider.viewId } },
                () => this.generator.gitService.pull(repo)
              );
              this.setBusy(true, "generate");
              message = await this.generateMessage();
              this.setBusy(true, "commit");
            }
            if (!repo.state.indexChanges.length && m.mode !== "amend") {
              // 沒有暫存檔案時比照 VS Code smart commit：自動加入所有變更
              const all = this.workingChanges(repo).map((c) => c.uri.fsPath);
              if (!all.length) {
                throw new Error("Nothing to commit");
              }
              await repo.add(all);
            }
            if (m.mode === "amend") {
              await repo.commit(message, { amend: true });
            } else {
              const push = m.mode === "push" || fullFlow ? true : m.mode === "noPush" ? false : undefined;
              await this.generator.gitService.commitAndPush(repo, message, push);
            }
            repo.inputBox.value = "";
            this.view?.webview.postMessage({ type: "message", message: "" });
            this.generator.outputChannel.appendLine(`Successfully committed: ${message}`);
          } finally {
            this.setBusy(false);
          }
          return;
        }

        case "stage":
          await repo?.add([vscode.Uri.parse(m.uri).fsPath]);
          return;
        case "unstage":
          await repo?.revert([vscode.Uri.parse(m.uri).fsPath]);
          return;
        case "stageAll":
          if (repo) {
            await repo.add(this.workingChanges(repo).map((c) => c.uri.fsPath));
          }
          return;
        case "unstageAll":
          if (repo) {
            await repo.revert(repo.state.indexChanges.map((c) => c.uri.fsPath));
          }
          return;

        case "selectProvider":
          await vscode.commands.executeCommand("deepseek.selectProvider");
          return;
        case "selectLanguage":
          await vscode.commands.executeCommand("deepseek.selectLanguage");
          return;
        case "selectStyle":
          // customPrompt 會取代風格設定，此時切換風格沒有效果，改為開啟該設定
          if (vscode.workspace.getConfiguration("deepseekCommit").get<string>("customPrompt", "").trim()) {
            await vscode.commands.executeCommand("workbench.action.openSettings", "deepseekCommit.customPrompt");
          } else {
            await vscode.commands.executeCommand("deepseek.selectCommitStyle");
          }
          return;

        case "open":
          await vscode.commands.executeCommand("vscode.open", vscode.Uri.parse(m.uri));
          return;

        case "diff": {
          if (!this.api) {
            return;
          }
          const uri = vscode.Uri.parse(m.uri);
          const name = path.basename(uri.fsPath);
          const all = repo
            ? [...repo.state.indexChanges, ...repo.state.workingTreeChanges, ...repo.state.untrackedChanges]
            : [];
          const change = all.find((c) => c.uri.toString() === m.uri);
          const s = change ? STATUS[change.status] : undefined;
          if (s?.kind === "untracked" || s?.letter === "A") {
            await vscode.commands.executeCommand("vscode.open", uri);
          } else if (m.group === "staged") {
            await vscode.commands.executeCommand(
              "vscode.diff",
              this.api.toGitUri(uri, "HEAD"),
              this.api.toGitUri(uri, ""),
              `${name} (Index)`
            );
          } else if (s?.kind === "deleted") {
            await vscode.commands.executeCommand("vscode.open", this.api.toGitUri(uri, ""));
          } else {
            await vscode.commands.executeCommand(
              "vscode.diff",
              this.api.toGitUri(uri, ""),
              uri,
              `${name} (Working Tree)`
            );
          }
          return;
        }
      }
    } catch (error) {
      if (error instanceof Error && error.message === "Cancelled") {
        this.generator.outputChannel.appendLine("Cancelled by user");
        return;
      }
      const result = handleError(error);
      this.generator.outputChannel.appendLine(`Error: ${result.error}`);
      vscode.window.showErrorMessage(result.error!);
    }
  }

  // ---------------------------------------------------------------- html

  private html(webview: vscode.Webview): string {
    const nonce = Array.from({ length: 32 }, () =>
      "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789".charAt(Math.floor(Math.random() * 62))
    ).join("");
    const css = webview.asWebviewUri(vscode.Uri.joinPath(this.extensionUri, "media", "scm.css"));
    const js = webview.asWebviewUri(vscode.Uri.joinPath(this.extensionUri, "media", "scm.js"));
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${webview.cspSource}; script-src 'nonce-${nonce}';">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<link href="${css}" rel="stylesheet">
</head>
<body>
  <div id="no-repo" class="hidden">No Git repository found in this workspace.</div>
  <div id="main">
    <div class="input-wrap">
      <textarea id="msg" rows="3" placeholder="Message (Ctrl+Enter to commit)"></textarea>
      <button id="gen" class="icon-btn gen" title="Generate Commit Message with AI"><svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor"><path d="M6 1l1.1 3.4L10.5 5.5 7.1 6.6 6 10 4.9 6.6 1.5 5.5l3.4-1.1z"/><path d="M12 8l.7 1.8L14.5 10.5l-1.8.7L12 13l-.7-1.8L9.5 10.5l1.8-.7z"/><path d="M11.5 1.5l.4 1 1 .4-1 .4-.4 1-.4-1-1-.4 1-.4z"/></svg></button>
    </div>
    <button id="style-row" class="style-row">
      <span class="style-label">Style:</span><span id="style-name"></span><span id="style-example"></span>
    </button>
    <button id="lang-row" class="style-row">
      <span class="style-label">Language:</span><span id="lang-name"></span>
    </button>
    <div class="commit-row">
      <button id="commit" class="primary main-btn"><svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor"><path d="M13.6 3.6l-7.4 7.4-3.8-3.8-.8.8 4.6 4.6 8.2-8.2z"/></svg><span id="commit-label">Commit &amp; Push</span></button>
      <button id="more" class="primary drop-btn" title="More Actions..."><svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor"><path d="M8 10.7L3.6 6.3l.7-.7L8 9.3l3.7-3.7.7.7z"/></svg></button>
      <div id="menu" class="menu hidden">
        <div class="menu-item" data-mode="pullGeneratePush" title="Pull, generate a message with AI, then commit and push without review">Pull, Generate, Commit &amp; Push</div>
        <div class="menu-sep"></div>
        <div class="menu-item" data-mode="push">Commit &amp; Push</div>
        <div class="menu-item" data-mode="noPush">Commit (no push)</div>
        <div class="menu-sep"></div>
        <div class="menu-item" data-mode="amend">Commit (Amend)</div>
      </div>
    </div>
    <div id="ai-toggle" class="ai-toggle" title="AI settings">
      <span class="twistie"></span><span id="ai-summary"></span>
    </div>
    <div id="ai-settings" class="ai-settings"></div>
    <div id="groups"></div>
  </div>
  <script nonce="${nonce}" src="${js}"></script>
</body>
</html>`;
  }

  dispose() {
    this.disposables.forEach((d) => d.dispose());
    this.repoListeners.forEach((d) => d.dispose());
  }
}

export function registerSourceControlView(context: vscode.ExtensionContext, generator: CommitGenerator) {
  const provider = new SourceControlViewProvider(context.extensionUri, generator);
  context.subscriptions.push(
    provider,
    vscode.window.registerWebviewViewProvider(SourceControlViewProvider.viewId, provider, {
      webviewOptions: { retainContextWhenHidden: true },
    }),
    vscode.commands.registerCommand("deepseek.generateMessage", () => provider.generate()),
    vscode.commands.registerCommand("deepseek.refreshChanges", () => provider.refresh())
  );
}

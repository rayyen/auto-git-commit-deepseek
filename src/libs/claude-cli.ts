import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import * as vscode from "vscode";

const isWin = process.platform === "win32";
const NAMES = isWin ? ["claude.exe", "claude.cmd", "claude"] : ["claude"];

function isFile(p: string): boolean {
  try {
    return fs.statSync(p).isFile();
  } catch {
    return false;
  }
}

/**
 * 找出 Claude Code CLI：先找 PATH，再找常見安裝位置。
 * VS Code 的 PATH 常常不含 ~/.local/bin（Windows 原生安裝程式的位置），所以要額外找。
 */
export function findClaudeCli(): string | undefined {
  const home = os.homedir();
  const dirs = [
    ...(process.env.PATH ?? "").split(path.delimiter).filter(Boolean),
    path.join(home, ".local", "bin"),
    path.join(home, ".claude", "local"),
    ...(isWin
      ? [path.join(process.env.APPDATA ?? path.join(home, "AppData", "Roaming"), "npm")]
      : ["/usr/local/bin", "/opt/homebrew/bin", path.join(home, ".npm-global", "bin")]),
  ];
  for (const dir of dirs) {
    for (const name of NAMES) {
      const candidate = path.join(dir, name);
      if (isFile(candidate)) {
        return candidate;
      }
    }
  }
  return undefined;
}

/** 設定值優先；沒有設定就自動偵測 */
export function resolveClaudeCli(): string | undefined {
  const configured = vscode.workspace.getConfiguration("deepseekCommit").get<string>("claudeCodePath", "").trim();
  return configured || findClaudeCli();
}

/**
 * 選擇 Claude Code provider 時呼叫：找得到就告知位置，找不到就請使用者選擇執行檔並存入設定。
 * 回傳 false 代表使用者取消。
 */
export async function ensureClaudeCli(): Promise<boolean> {
  const config = vscode.workspace.getConfiguration("deepseekCommit");
  const configured = config.get<string>("claudeCodePath", "").trim();
  if (configured && isFile(configured)) {
    return true;
  }

  const found = findClaudeCli();
  if (found) {
    vscode.window.showInformationMessage(`Using Claude Code CLI at ${found}`);
    return true;
  }

  const choice = await vscode.window.showWarningMessage(
    configured
      ? `找不到設定的 Claude Code CLI：${configured}`
      : "找不到 Claude Code CLI（claude）。請選擇它的執行檔位置；若尚未安裝，請先安裝並在終端機執行 claude 登入訂閱帳號。",
    { modal: true },
    "Browse…"
  );
  if (choice !== "Browse…") {
    return false;
  }

  return browseClaudeCli();
}

/** 讓使用者選擇 Claude Code CLI 執行檔並存入設定；取消回傳 false */
export async function browseClaudeCli(): Promise<boolean> {
  const config = vscode.workspace.getConfiguration("deepseekCommit");
  const picked = await vscode.window.showOpenDialog({
    title: "Select the Claude Code CLI executable",
    canSelectMany: false,
    openLabel: "Use this Claude Code CLI",
    defaultUri: vscode.Uri.file(path.join(os.homedir(), ".local", "bin")),
    filters: isWin ? { Executable: ["exe", "cmd"], "All files": ["*"] } : undefined,
  });
  if (!picked?.[0]) {
    return false;
  }
  await config.update("claudeCodePath", picked[0].fsPath, vscode.ConfigurationTarget.Global);
  vscode.window.showInformationMessage(`Claude Code CLI set to ${picked[0].fsPath}`);
  return true;
}

import * as vscode from "vscode";
import { ConfigManager } from "./libs/config";
import { createCommitGenerator, registerCommands } from "./libs/command";
import { registerSourceControlView } from "./views/source-control-view";

export async function activate(context: vscode.ExtensionContext) {
  const configManager = new ConfigManager(context);
  const generator = createCommitGenerator(configManager);
  registerCommands(context, generator);
  registerSourceControlView(context, generator);
}

export function deactivate() {}

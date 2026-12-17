import * as vscode from "vscode";
import { GitOptions } from "../models/types";
import { Repository } from "../models/git";

export class GitService {
  private gitExtension = vscode.extensions.getExtension("vscode.git")?.exports;

  async getRepository(): Promise<Repository> {
    if (!this.gitExtension) {
      throw new Error("Git extension not found");
    }

    const git = this.gitExtension.getAPI(1);

    if (!git.repositories.length) {
      throw new Error(
        "Nothing to commit or No Git repository found, try git add . ?"
      );
    }

    return git.repositories[0];
  }

  async getStagedDiff(
    repository: Repository,
    options: GitOptions
  ): Promise<string> {
    await repository.status();
    let d = await repository.diff(true);
    if (d === "" && options.autoAdd) {
      // 沒有暫存內容時，自動加入 git 回報的變更檔案。
      // 不能用 `${rootUri.path}/*`：Windows 上 path 會是 "/d:/..."，git 會回報
      // "pathspec '*' did not match any files"（exit code 128）
      const seen = new Set<string>();
      const paths = [
        ...repository.state.workingTreeChanges,
        ...repository.state.untrackedChanges,
      ]
        .map((c) => c.uri.fsPath)
        .filter((p) => (seen.has(p) ? false : (seen.add(p), true)));
      if (paths.length) {
        await repository.add(paths);
        d = await repository.diff(true);
      }
    }
    return d;
  }

  /** 先取得遠端更新；失敗或有衝突時丟出錯誤，讓呼叫端不會繼續 commit */
  async pull(repository: Repository): Promise<void> {
    await repository.status();
    if (!repository.state.HEAD?.upstream) {
      throw new Error(
        "This branch has no upstream, so nothing was committed. Run: git push --set-upstream origin <branch>"
      );
    }
    if (!repository.state.mergeChanges.length) {
      try {
        await repository.pull();
      } catch (error) {
        const e = error as { stderr?: string; message?: string };
        const detail = (e.stderr || e.message || String(error)).trim();
        throw new Error(`Pull failed, so nothing was committed: ${detail}`);
      }
      await repository.status();
    }
    if (repository.state.mergeChanges.length) {
      throw new Error("There are merge conflicts, so nothing was committed. Resolve them and try again.");
    }
  }

  async commitAndPush(
    repository: Repository,
    message: string,
    push?: boolean
  ): Promise<void> {
    repository.inputBox.value = message;
    await repository.commit(message);

    const config = vscode.workspace.getConfiguration("deepseekCommit");
    if (push ?? config.get("autoPush", true)) {
      await repository.push();
    }
  }
}

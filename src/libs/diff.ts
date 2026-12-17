import { DiffFilterOptions } from "../models/types";

export class DiffProcessor {
  static process(diff: string, options: DiffFilterOptions): string {
    const excludeFiles = (options.excludeFiles ?? [])
      .filter((pattern) => pattern.trim())
      .map((pattern) => this.filePatternToRegExp(pattern.trim()));
    const excludePatterns = options.excludePatterns ?? [];

    // 排除的檔案要連同內容一起略過，直到下一個檔案的 "diff --git" 標題為止。
    // 內容行必定以 "+"、"-" 或空白開頭，不會被誤認為標題
    let skipFile = false;
    return diff
      .split("\n")
      .filter((line) => {
        if (line.startsWith("diff --git ")) {
          const path = this.filePath(line);
          skipFile = excludeFiles.some((regex) => regex.test(path));
          return false;
        }
        return (
          !skipFile &&
          /^[+-]/.test(line) &&
          !excludePatterns.some((regex) => regex.test(line.trim()))
        );
      })
      .join("\n");
  }

  /** 從 "diff --git a/舊路徑 b/新路徑" 取出新路徑；路徑可能含空白，或被 git 加上引號 */
  private static filePath(header: string): string {
    const line = header.trim().replace(/"$/, "");
    return line.match(/^.* "?b\/(.*)$/)?.[1] ?? line;
  }

  /** 比對路徑結尾：".svg"、"package-lock.json"、"*.min.js"、"dist/*"，不分大小寫 */
  private static filePatternToRegExp(pattern: string): RegExp {
    const source = pattern
      .split("*")
      .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
      .join(".*");
    return new RegExp(`${source}$`, "i");
  }
}

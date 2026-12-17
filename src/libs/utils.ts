import { CommitMessageResponse } from "../models/types";
import { CommitStyle, getCommitStyle } from "./styles";

export function extractCommitMessage(response: string): string {
  const codeBlocks = extractCodeBlocks(response);
  const text = (codeBlocks.length > 0 ? codeBlocks[0] : response)
    // 移除推理模型的 <think> 區塊
    .replace(/<think>[\s\S]*?<\/think>/g, "")
    .trim();
  // 保留多行 body（Conventional + Body / Angular 需要），只去除外層引號
  return text.replace(/^["'`]+|["'`]+$/g, "").trim();
}

function extractCodeBlocks(text: string): string[] {
  const regex = /```[\s\S]*?\n([\s\S]*?)\n```/g;
  const matches = [];
  let match;

  while ((match = regex.exec(text)) !== null) {
    matches.push(match[1].trim());
  }

  return matches;
}

export function handleError(error: unknown): CommitMessageResponse {
  if (error instanceof Error) {
    console.error(error);
    return { success: false, error: error.message };
  }
  return { success: false, error: "Unknown error occurred" };
}



const DEFAULT_PROMPT = (diff: string, language: string, style: CommitStyle) => `
Generate a git commit message for the following staged changes.

Style: ${style.label}
${style.rules}
- Write the description and body in ${language}. Keep type, scope, footer keywords (e.g. BREAKING CHANGE, Closes), code identifiers and file names as they are
- The example below shows the format only, not the language

Example of the expected shape:
${style.example}

Changes:
${diff}
`;

export function buildPrompt(
  diff: string,
  language: string,
  customPrompt: string,
  styleId = "conventional"
): string {
  const template = customPrompt.trim()
    ? customPrompt
    : DEFAULT_PROMPT("{{diff}}", "{{language}}", getCommitStyle(styleId));
  // 用 function replacer，避免 diff 內的 "$&" 等字元被當成替換語法
  return template
    .replace(/\{\{language\}\}/g, () => language)
    .replace(/\{\{diff\}\}/g, () => diff);
}

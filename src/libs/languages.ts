/** commit message 常用語言；id 存入 deepseekCommit.language */
export interface CommitLanguage {
  id: string;
  /** 顯示在介面上的名稱 */
  label: string;
  /** 寫進 prompt 的名稱，比語言代碼明確，可避免繁簡中文混淆 */
  promptName: string;
}

export const LANGUAGES: CommitLanguage[] = [
  { id: "en", label: "English", promptName: "English" },
  { id: "zh-TW", label: "繁體中文", promptName: "Traditional Chinese (Taiwan)" },
  { id: "zh-CN", label: "简体中文", promptName: "Simplified Chinese" },
  { id: "ja", label: "日本語", promptName: "Japanese" },
  { id: "ko", label: "한국어", promptName: "Korean" },
  { id: "es", label: "Español", promptName: "Spanish" },
  { id: "fr", label: "Français", promptName: "French" },
  { id: "de", label: "Deutsch", promptName: "German" },
  { id: "pt-BR", label: "Português (Brasil)", promptName: "Brazilian Portuguese" },
  { id: "ru", label: "Русский", promptName: "Russian" },
  { id: "vi", label: "Tiếng Việt", promptName: "Vietnamese" },
  { id: "th", label: "ไทย", promptName: "Thai" },
  { id: "id", label: "Bahasa Indonesia", promptName: "Indonesian" },
];

/** 清單以外的值（例如 "it" 或 "Italian"）原樣使用；空白視為英文 */
export function getLanguage(value: string): CommitLanguage {
  const id = value.trim();
  if (!id) {
    return LANGUAGES[0];
  }
  return (
    LANGUAGES.find((l) => l.id.toLowerCase() === id.toLowerCase()) ?? { id, label: id, promptName: id }
  );
}

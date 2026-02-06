import { writeFileSync, readFileSync, existsSync } from "fs";
import { join } from "path";
import { homedir } from "os";

const PROMPT_FILE = join(homedir(), ".switchly_prompt");

/**
 * Path to the file used for showing the current profile in the shell prompt.
 * Users can add to their prompt: $(cat ~/.switchly_prompt 2>/dev/null)
 */
export function getPromptFilePath(): string {
  return PROMPT_FILE;
}

/**
 * Write the current profile name to the prompt file so the shell prompt can display it.
 * Pass null to clear (no active profile).
 */
export function writePromptFile(profileName: string | null): void {
  try {
    writeFileSync(PROMPT_FILE, profileName ?? "", "utf-8");
  } catch {
    // Ignore (e.g. read-only home dir)
  }
}

/**
 * Read the current profile name from the prompt file (for `switchly prompt` command).
 */
export function readPromptFile(): string {
  try {
    if (existsSync(PROMPT_FILE)) {
      return readFileSync(PROMPT_FILE, "utf-8").trim();
    }
  } catch {
    // Ignore
  }
  return "";
}

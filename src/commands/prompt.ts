import { readPromptFile } from "../services/promptFile.js";

/**
 * Print the current profile name for use in the shell prompt.
 * Usage in .zshrc / .bashrc: PS1='[$(switchly prompt)] %# '
 */
export function promptCommand(): void {
  process.stdout.write(readPromptFile());
}

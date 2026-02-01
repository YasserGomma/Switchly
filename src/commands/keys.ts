import chalk from "chalk";
import { log } from "../utils/logger.js";
import { listSSHKeys } from "../services/git.js";
import { readFile } from "fs/promises";

export async function keysCommand(): Promise<void> {
  log.title("SSH Keys");

  const keys = await listSSHKeys();

  if (keys.length === 0) {
    log.info("No SSH keys found in ~/.ssh/");
    console.log(chalk.dim("\nGenerate one with: ssh-keygen -t ed25519"));
    return;
  }

  for (const keyPath of keys) {
    const keyName = keyPath.split("/").pop() || keyPath;
    const isGhswitch = keyName.startsWith("switchly_");

    // Read the public key content
    try {
      const content = await readFile(keyPath, "utf-8");
      const parts = content.trim().split(" ");
      const keyType = parts[0] || "unknown";
      const comment = parts[2] || "";

      const indicator = isGhswitch ? chalk.green("● ") : chalk.dim("○ ");
      const nameStr = isGhswitch ? chalk.green(keyName) : chalk.white(keyName);

      console.log(`${indicator}${nameStr}`);
      console.log(chalk.dim(`    Type:    ${keyType}`));
      if (comment) {
        console.log(chalk.dim(`    Comment: ${comment}`));
      }
      console.log(chalk.dim(`    Path:    ${keyPath}`));
      console.log();
    } catch {
      console.log(chalk.dim(`○ ${keyName}`));
      console.log(chalk.dim(`    Path: ${keyPath}`));
      console.log();
    }
  }

  console.log(chalk.dim(`${keys.length} key(s) found`));
}

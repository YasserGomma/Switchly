import { readFile, writeFile, access, chmod } from "fs/promises";
import { join } from "path";
import chalk from "chalk";
import { log } from "../utils/logger.js";
import {
  getActiveProfileName,
  getBindings,
  profileExists,
  findRestriction,
} from "../services/store.js";
import { isGitRepo } from "../services/git.js";

const HOOK_MARKER = "# switchly-guard";

interface GuardOptions {
  strict?: boolean;
}

export async function guardCommand(
  subcommand?: string,
  options: GuardOptions = {}
): Promise<void> {
  switch (subcommand) {
    case "install":
      return guardInstall();
    case "remove":
      return guardRemove();
    case "check":
      return guardCheck(options);
    default:
      log.info("Usage:");
      console.log(chalk.dim("  switchly guard install   - Install pre-commit hook in current repo"));
      console.log(chalk.dim("  switchly guard remove    - Remove the hook"));
      console.log(chalk.dim("  switchly guard check     - Run profile check (called by hook)"));
  }
}

async function guardInstall(): Promise<void> {
  const inRepo = await isGitRepo();
  if (!inRepo) {
    log.error("Not a Git repository. Run this inside a Git repo.");
    return;
  }

  const hooksDir = join(process.cwd(), ".git", "hooks");
  const hookPath = join(hooksDir, "pre-commit");

  const hookSnippet = `\n${HOOK_MARKER}\nswitchly guard check --strict || exit 1\n`;

  try {
    // Check if hook file exists
    let existingContent = "";
    try {
      existingContent = await readFile(hookPath, "utf-8");
    } catch {
      // File doesn't exist
    }

    // Check if already installed
    if (existingContent.includes(HOOK_MARKER)) {
      log.info("Switchly guard is already installed in this repo.");
      return;
    }

    if (existingContent) {
      // Append to existing hook
      await writeFile(hookPath, existingContent.trimEnd() + "\n" + hookSnippet, "utf-8");
    } else {
      // Create new hook file
      await writeFile(hookPath, "#!/bin/sh\n" + hookSnippet, "utf-8");
    }

    await chmod(hookPath, 0o755);
    log.success("Pre-commit guard hook installed.");

    // Check if there's a .switchlyrc or binding for this repo
    const cwd = process.cwd();
    const bindings = getBindings();
    const hasBind = Object.keys(bindings).some(
      (path) => cwd === path || cwd.startsWith(path + "/")
    );

    let hasRc = false;
    try {
      await access(join(cwd, ".switchlyrc"));
      hasRc = true;
    } catch {
      // No .switchlyrc
    }

    const hasRestriction = findRestriction(cwd) !== null;

    if (!hasBind && !hasRc && !hasRestriction) {
      console.log();
      log.warning("No profile is associated with this repo yet.");
      console.log(chalk.dim("  Set one with: switchly auto set <profile>"));
      console.log(chalk.dim("  Or bind with: switchly bind <profile>"));
      console.log(chalk.dim("  Or restrict with: switchly restrict <profile>"));
    }
  } catch (error: any) {
    log.error(`Failed to install hook: ${error.message}`);
  }
}

async function guardRemove(): Promise<void> {
  const inRepo = await isGitRepo();
  if (!inRepo) {
    log.error("Not a Git repository.");
    return;
  }

  const hookPath = join(process.cwd(), ".git", "hooks", "pre-commit");

  try {
    const content = await readFile(hookPath, "utf-8");

    if (!content.includes(HOOK_MARKER)) {
      log.info("Switchly guard is not installed in this repo.");
      return;
    }

    // Remove the switchly guard snippet
    const lines = content.split("\n");
    const newLines: string[] = [];
    let skipNext = false;

    for (const line of lines) {
      if (line.trim() === HOOK_MARKER) {
        skipNext = true;
        continue;
      }
      if (skipNext) {
        // Skip the command line after the marker
        skipNext = false;
        continue;
      }
      newLines.push(line);
    }

    const newContent = newLines.join("\n").trim();

    if (newContent === "#!/bin/sh" || newContent === "") {
      // Hook is now empty, could remove but safer to leave the shebang
      await writeFile(hookPath, "#!/bin/sh\n", "utf-8");
    } else {
      await writeFile(hookPath, newContent + "\n", "utf-8");
    }

    log.success("Switchly guard hook removed.");
  } catch (error: any) {
    if (error.code === "ENOENT") {
      log.info("No pre-commit hook found.");
    } else {
      log.error(`Failed to remove hook: ${error.message}`);
    }
  }
}

async function guardCheck(options: GuardOptions): Promise<void> {
  const cwd = process.cwd();
  const activeProfile = getActiveProfileName();

  // Determine expected profile
  let expectedProfile: string | null = null;
  let source = "";

  // Check restrictions first (highest priority)
  const restriction = findRestriction(cwd);
  if (restriction) {
    expectedProfile = restriction.profileName;
    source = "restriction";
  }

  // Check bindings (only if no restriction matched)
  if (!expectedProfile) {
    const bindings = getBindings();
    for (const [boundPath, profileName] of Object.entries(bindings)) {
      if (cwd === boundPath || cwd.startsWith(boundPath + "/")) {
        expectedProfile = profileName;
        source = "binding";
        break;
      }
    }
  }

  // Fall back to .switchlyrc
  if (!expectedProfile) {
    try {
      const rcPath = join(cwd, ".switchlyrc");
      const content = await readFile(rcPath, "utf-8");
      const data = JSON.parse(content);
      if (data.profile) {
        expectedProfile = data.profile;
        source = ".switchlyrc";
      }
    } catch {
      // No .switchlyrc
    }
  }

  // No expected profile configured - pass silently
  if (!expectedProfile) {
    process.exit(0);
  }

  // Check if expected profile exists
  if (!profileExists(expectedProfile)) {
    log.warning(`Guard: Expected profile "${expectedProfile}" does not exist.`);
    process.exit(0);
  }

  // Compare
  if (activeProfile !== expectedProfile) {
    console.log();
    log.warning("Profile mismatch detected!");
    console.log(chalk.yellow(`  Expected: ${expectedProfile} (from ${source})`));
    console.log(chalk.yellow(`  Active:   ${activeProfile || "(none)"}`));
    console.log();

    if (options.strict) {
      log.error("Commit blocked by switchly guard (strict mode).");
      console.log(chalk.dim(`  Switch with: switchly use ${expectedProfile}`));
      process.exit(1);
    }

    // In non-strict mode, still exit 1 from hook context to block
    // The hook script uses || exit 1, so returning non-zero blocks the commit
    log.error("Commit blocked. Switch to the correct profile first.");
    console.log(chalk.dim(`  Run: switchly use ${expectedProfile}`));
    process.exit(1);
  }

  // Profile matches - all good
  process.exit(0);
}

import { readFile, writeFile, unlink, access } from "fs/promises";
import { join, dirname, resolve } from "path";
import { homedir } from "os";
import chalk from "chalk";
import { log } from "../utils/logger.js";
import {
  getProfile,
  getActiveProfileName,
  setActiveProfile,
  getBindings,
  addHistoryEvent,
  profileExists,
  findRestriction,
} from "../services/store.js";
import { writePromptFile } from "../services/promptFile.js";
import { setGitUser, setSigningConfig, disableSigning } from "../services/git.js";
import { switchGhAuth, isGhInstalled } from "../services/gh.js";

const RC_FILE = ".switchlyrc";

interface AutoOptions {
  quiet?: boolean;
}

export async function autoCommand(
  subcommand?: string,
  arg?: string,
  options: AutoOptions = {}
): Promise<void> {
  switch (subcommand) {
    case "set":
      return autoSet(arg);
    case "remove":
      return autoRemove();
    case "check":
      return autoCheck(options);
    case "install":
      return autoInstall();
    default:
      log.info("Usage:");
      console.log(chalk.dim("  switchly auto set <profile>  - Set auto-switch for current directory"));
      console.log(chalk.dim("  switchly auto remove         - Remove auto-switch for current directory"));
      console.log(chalk.dim("  switchly auto check          - Check and switch profile (for shell hook)"));
      console.log(chalk.dim("  switchly auto install         - Show shell hook installation instructions"));
  }
}

async function autoSet(profileName?: string): Promise<void> {
  if (!profileName) {
    log.error("Usage: switchly auto set <profile>");
    return;
  }

  if (!profileExists(profileName)) {
    log.error(`Profile "${profileName}" not found.`);
    return;
  }

  const rcPath = join(process.cwd(), RC_FILE);
  const content = JSON.stringify({ profile: profileName }, null, 2) + "\n";

  try {
    await writeFile(rcPath, content, "utf-8");
    log.success(`Created ${RC_FILE} with profile "${profileName}"`);
    console.log(chalk.dim(`  Path: ${rcPath}`));
    console.log(chalk.dim("\n  This directory will now auto-switch to this profile."));
    console.log(chalk.dim("  Run `switchly auto install` to set up the shell hook."));
  } catch (error: any) {
    log.error(`Failed to create ${RC_FILE}: ${error.message}`);
  }
}

async function autoRemove(): Promise<void> {
  const rcPath = join(process.cwd(), RC_FILE);

  try {
    await access(rcPath);
    await unlink(rcPath);
    log.success(`Removed ${RC_FILE} from current directory.`);
  } catch {
    log.info(`No ${RC_FILE} found in current directory.`);
  }
}

async function autoCheck(options: AutoOptions): Promise<void> {
  const quiet = options.quiet || false;
  const cwd = process.cwd();

  // Priority 0: Check restrictions (hard lock)
  const restriction = findRestriction(cwd);
  if (restriction) {
    await switchToProfile(restriction.profileName, "bind", quiet);
    return;
  }

  // Priority 1: Check bindings
  const bindings = getBindings();

  for (const [boundPath, profileName] of Object.entries(bindings)) {
    if (cwd === boundPath || cwd.startsWith(boundPath + "/")) {
      await switchToProfile(profileName, "bind", quiet);
      return;
    }
  }

  // Priority 2: Walk up looking for .switchlyrc
  const rcProfile = await findRcProfile(cwd);
  if (rcProfile) {
    await switchToProfile(rcProfile, "auto", quiet);
    return;
  }

  // No auto-switch config found - do nothing
}

async function findRcProfile(startDir: string): Promise<string | null> {
  let dir = resolve(startDir);
  const home = homedir();

  while (true) {
    const rcPath = join(dir, RC_FILE);
    try {
      const content = await readFile(rcPath, "utf-8");
      const data = JSON.parse(content);
      if (data.profile && typeof data.profile === "string") {
        return data.profile;
      }
    } catch {
      // File doesn't exist or isn't valid JSON
    }

    // Stop at home directory or root
    if (dir === home || dir === dirname(dir)) {
      break;
    }

    dir = dirname(dir);
  }

  return null;
}

async function switchToProfile(
  profileName: string,
  trigger: "auto" | "bind",
  quiet: boolean
): Promise<void> {
  const currentProfile = getActiveProfileName();

  // Already on the right profile
  if (currentProfile === profileName) {
    return;
  }

  const profile = getProfile(profileName);
  if (!profile) {
    if (!quiet) {
      log.warning(`Auto-switch profile "${profileName}" not found.`);
    }
    return;
  }

  // Record history
  addHistoryEvent({
    from: currentProfile,
    to: profileName,
    timestamp: new Date().toISOString(),
    trigger,
  });

  // Switch Git config
  try {
    await setGitUser(profile.gitName, profile.gitEmail);
  } catch {
    // Silently continue
  }

  // Switch signing
  if (profile.signCommits && profile.signingKey) {
    try {
      await setSigningConfig(profile.signingKey, profile.signingFormat, true);
    } catch {
      // Silently continue
    }
  } else {
    try {
      await disableSigning();
    } catch {
      // Ignore
    }
  }

  // Switch GitHub CLI auth
  if (profile.ghToken) {
    const ghInstalled = await isGhInstalled();
    if (ghInstalled) {
      try {
        await switchGhAuth(profile.ghToken);
      } catch {
        // Silently continue
      }
    }
  }

  setActiveProfile(profileName);
  writePromptFile(profileName);

  if (!quiet) {
    log.success(`Auto-switched to "${profileName}" (${trigger})`);
  }
}

async function autoInstall(): Promise<void> {
  log.title("Shell Hook Installation");

  console.log(chalk.cyan("Zsh") + chalk.dim(" (add to ~/.zshrc):"));
  console.log();
  console.log(chalk.white(`  # Switchly auto-switch`));
  console.log(chalk.white(`  switchly_auto_switch() {`));
  console.log(chalk.white(`    switchly auto check --quiet 2>/dev/null`));
  console.log(chalk.white(`  }`));
  console.log(chalk.white(`  chpwd_functions=(\${chpwd_functions[@]} "switchly_auto_switch")`));

  console.log();
  console.log(chalk.cyan("Bash") + chalk.dim(" (add to ~/.bashrc):"));
  console.log();
  console.log(chalk.white(`  # Switchly auto-switch`));
  console.log(chalk.white(`  switchly_auto_switch() {`));
  console.log(chalk.white(`    switchly auto check --quiet 2>/dev/null`));
  console.log(chalk.white(`  }`));
  console.log(chalk.white(`  PROMPT_COMMAND="switchly_auto_switch;\${PROMPT_COMMAND}"`));

  console.log();
  console.log(chalk.cyan("Fish") + chalk.dim(" (add to ~/.config/fish/config.fish):"));
  console.log();
  console.log(chalk.white(`  # Switchly auto-switch`));
  console.log(chalk.white(`  function __switchly_auto_switch --on-variable PWD`));
  console.log(chalk.white(`    switchly auto check --quiet 2>/dev/null`));
  console.log(chalk.white(`  end`));

  console.log();
  log.dim("After adding the hook, restart your shell or source the config file.");
}

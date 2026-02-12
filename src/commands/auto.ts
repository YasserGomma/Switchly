import { readFile, writeFile, unlink, access, appendFile } from "fs/promises";
import { join, dirname, resolve } from "path";
import { homedir } from "os";
import { existsSync, readFileSync } from "fs";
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
    case "uninstall":
      return autoUninstall();
    default:
      log.info("Usage:");
      console.log(chalk.dim("  switchly auto set <profile>  - Set auto-switch for current directory"));
      console.log(chalk.dim("  switchly auto remove         - Remove auto-switch for current directory"));
      console.log(chalk.dim("  switchly auto check          - Check and switch profile (for shell hook)"));
      console.log(chalk.dim("  switchly auto install        - Add shell hook to your shell config"));
      console.log(chalk.dim("  switchly auto uninstall      - Remove shell hook from your shell config"));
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

const HOOK_MARKER = "# Switchly auto-switch";

const ZSH_HOOK = `
${HOOK_MARKER}
switchly_auto_switch() {
  switchly auto check --quiet 2>/dev/null
}
chpwd_functions=(\${chpwd_functions[@]} "switchly_auto_switch")
`;

const BASH_HOOK = `
${HOOK_MARKER}
switchly_auto_switch() {
  switchly auto check --quiet 2>/dev/null
}
PROMPT_COMMAND="switchly_auto_switch;\${PROMPT_COMMAND}"
`;

const FISH_HOOK = `
${HOOK_MARKER}
function __switchly_auto_switch --on-variable PWD
  switchly auto check --quiet 2>/dev/null
end
`;

function detectShell(): { name: string; configPath: string; hook: string } | null {
  const shell = process.env.SHELL || "";
  const home = homedir();

  if (shell.includes("zsh")) {
    return { name: "Zsh", configPath: join(home, ".zshrc"), hook: ZSH_HOOK };
  }
  if (shell.includes("bash")) {
    const bashrc = join(home, ".bashrc");
    const profile = join(home, ".bash_profile");
    const configPath = existsSync(bashrc) ? bashrc : profile;
    return { name: "Bash", configPath, hook: BASH_HOOK };
  }
  if (shell.includes("fish")) {
    return {
      name: "Fish",
      configPath: join(home, ".config", "fish", "config.fish"),
      hook: FISH_HOOK,
    };
  }
  return null;
}

export async function autoInstall(): Promise<void> {
  const shell = detectShell();

  if (!shell) {
    log.error("Could not detect your shell. Supported: zsh, bash, fish.");
    return;
  }

  // Check if already installed
  if (existsSync(shell.configPath)) {
    const content = readFileSync(shell.configPath, "utf-8");
    if (content.includes(HOOK_MARKER)) {
      log.info(`Shell hook already installed in ${shell.configPath}`);
      return;
    }
  }

  try {
    await appendFile(shell.configPath, shell.hook, "utf-8");
    log.success(`Shell hook added to ${shell.configPath}`);
    console.log(chalk.dim(`\n  Restart your shell or run:`));
    console.log(chalk.cyan(`  source ${shell.configPath}`));
  } catch (error: any) {
    log.error(`Failed to write to ${shell.configPath}: ${error.message}`);
  }
}

async function autoUninstall(): Promise<void> {
  const shell = detectShell();

  if (!shell) {
    log.error("Could not detect your shell. Supported: zsh, bash, fish.");
    return;
  }

  if (!existsSync(shell.configPath)) {
    log.info("No shell config file found.");
    return;
  }

  const content = readFileSync(shell.configPath, "utf-8");
  if (!content.includes(HOOK_MARKER)) {
    log.info("Shell hook is not installed.");
    return;
  }

  const cleaned = content.replace(shell.hook, "");
  await writeFile(shell.configPath, cleaned, "utf-8");
  log.success(`Shell hook removed from ${shell.configPath}`);
  console.log(chalk.dim(`\n  Restart your shell or run:`));
  console.log(chalk.cyan(`  source ${shell.configPath}`));
}

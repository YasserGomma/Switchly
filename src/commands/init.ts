import inquirer from "inquirer";
import ora from "ora";
import chalk from "chalk";
import { log } from "../utils/logger.js";
import { addProfile, profileExists } from "../services/store.js";
import { getCurrentGitUser, getSigningConfig, listSSHKeys } from "../services/git.js";
import { readSSHConfig, parseSSHConfig } from "../services/ssh.js";
import { isGhInstalled, getGhAuthStatus } from "../services/gh.js";
import type { Profile } from "../types/index.js";

export async function initCommand(): Promise<void> {
  log.title("Initialize Profile from Existing Config");

  const spinner = ora("Scanning system configuration...").start();

  // Gather existing config
  const gitUser = await getCurrentGitUser();
  const signingConfig = await getSigningConfig();
  const sshConfigContent = await readSSHConfig();
  const sshConfigs = parseSSHConfig(sshConfigContent);
  const ghInstalled = await isGhInstalled();
  let ghUser: string | null = null;

  if (ghInstalled) {
    const ghStatus = await getGhAuthStatus();
    if (ghStatus.authenticated) {
      ghUser = ghStatus.user;
    }
  }

  // Find GitHub SSH host entries
  const githubHosts: Array<{ host: string; keyPath: string }> = [];
  for (const [host, config] of sshConfigs) {
    if (config.hostName === "github.com" || host.includes("github")) {
      githubHosts.push({ host, keyPath: config.identityFile });
    }
  }

  spinner.succeed("System configuration scanned");
  console.log();

  // Display findings
  console.log(chalk.cyan("Detected Configuration:"));

  if (gitUser.name || gitUser.email) {
    console.log(chalk.dim(`  Git Name:  ${gitUser.name || "(not set)"}`));
    console.log(chalk.dim(`  Git Email: ${gitUser.email || "(not set)"}`));
  } else {
    console.log(chalk.yellow("  No Git user configuration found"));
  }

  if (ghUser) {
    console.log(chalk.dim(`  GitHub CLI: Logged in as ${ghUser}`));
  } else {
    console.log(chalk.dim("  GitHub CLI: Not authenticated"));
  }

  if (githubHosts.length > 0) {
    console.log(chalk.dim(`  SSH Hosts:  ${githubHosts.length} GitHub host(s) found`));
    for (const h of githubHosts) {
      console.log(chalk.dim(`    - ${h.host} (${h.keyPath})`));
    }
  } else {
    console.log(chalk.dim("  SSH Hosts:  No GitHub SSH hosts found"));
  }

  if (signingConfig.signCommits) {
    console.log(chalk.dim(`  Signing:   ${signingConfig.signingFormat || "gpg"} (${signingConfig.signingKey})`));
  }

  console.log();

  if (!gitUser.name && !gitUser.email && githubHosts.length === 0) {
    log.warning("No existing configuration found to import.");
    console.log(chalk.dim("Run `switchly add` to create a new profile from scratch."));
    return;
  }

  // Ask to create profile
  const { proceed } = await inquirer.prompt([
    {
      type: "confirm",
      name: "proceed",
      message: "Create a profile from this configuration?",
      default: true,
    },
  ]);

  if (!proceed) {
    log.info("Init cancelled.");
    return;
  }

  // Select SSH host if multiple
  let selectedHost = "";
  let selectedKeyPath = "";

  if (githubHosts.length > 1) {
    const { host } = await inquirer.prompt([
      {
        type: "list",
        name: "host",
        message: "Select SSH host to use:",
        choices: githubHosts.map((h) => ({
          name: `${h.host} (${h.keyPath})`,
          value: h.host,
        })),
      },
    ]);
    const selected = githubHosts.find((h) => h.host === host)!;
    selectedHost = selected.host;
    selectedKeyPath = selected.keyPath;
  } else if (githubHosts.length === 1) {
    selectedHost = githubHosts[0].host;
    selectedKeyPath = githubHosts[0].keyPath;
  }

  const answers = await inquirer.prompt([
    {
      type: "input",
      name: "name",
      message: "Profile name:",
      validate: (input: string) => {
        if (!input.trim()) return "Profile name is required";
        if (!/^[a-z0-9-_]+$/i.test(input)) {
          return "Profile name can only contain letters, numbers, hyphens, and underscores";
        }
        if (profileExists(input)) {
          return `Profile "${input}" already exists`;
        }
        return true;
      },
    },
    {
      type: "input",
      name: "gitName",
      message: "Git username (user.name):",
      default: gitUser.name || "",
      validate: (input: string) => (input.trim() ? true : "Git name is required"),
    },
    {
      type: "input",
      name: "gitEmail",
      message: "Git email (user.email):",
      default: gitUser.email || "",
      validate: (input: string) => {
        if (!input.trim()) return "Email is required";
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input)) {
          return "Please enter a valid email address";
        }
        return true;
      },
    },
  ]);

  const profileName = answers.name.toLowerCase();

  const profile: Profile = {
    name: profileName,
    gitName: answers.gitName,
    gitEmail: answers.gitEmail,
    sshKeyPath: selectedKeyPath || "",
    sshHost: selectedHost || `github.com-${profileName}`,
    signingKey: signingConfig.signCommits ? (signingConfig.signingKey || undefined) : undefined,
    signingFormat: signingConfig.signCommits
      ? ((signingConfig.signingFormat as "gpg" | "ssh") || undefined)
      : undefined,
    signCommits: signingConfig.signCommits || false,
    createdAt: new Date().toISOString(),
  };

  addProfile(profile);
  log.success(`Profile "${profileName}" created from existing configuration.`);

  console.log("\n" + chalk.dim("To activate this profile, run:"));
  console.log(chalk.cyan(`  switchly use ${profileName}`));
}

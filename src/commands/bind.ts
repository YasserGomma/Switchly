import inquirer from "inquirer";
import chalk from "chalk";
import { log } from "../utils/logger.js";
import {
  getProfiles,
  profileExists,
  getBindings,
  setBinding,
  removeBinding,
} from "../services/store.js";
import { isGitRepo } from "../services/git.js";

export async function bindCommand(
  subcommandOrProfile?: string
): Promise<void> {
  switch (subcommandOrProfile) {
    case "remove":
      return bindRemove();
    case "list":
    case "ls":
      return bindList();
    case undefined:
      return bindInteractive();
    default:
      // Treat as a profile name
      return bindSet(subcommandOrProfile);
  }
}

async function bindSet(profileName: string): Promise<void> {
  if (!profileExists(profileName)) {
    log.error(`Profile "${profileName}" not found.`);
    return;
  }

  const cwd = process.cwd();
  const inRepo = await isGitRepo();

  if (!inRepo) {
    log.warning("Current directory is not a Git repository.");
    const { proceed } = await inquirer.prompt([
      {
        type: "confirm",
        name: "proceed",
        message: "Bind to this directory anyway?",
        default: false,
      },
    ]);
    if (!proceed) return;
  }

  setBinding(cwd, profileName);
  log.success(`Bound "${profileName}" to ${cwd}`);
  console.log(chalk.dim("\n  Auto-switch will use this profile when you enter this directory."));
  console.log(chalk.dim("  Run `switchly auto install` to set up the shell hook."));
}

async function bindInteractive(): Promise<void> {
  const profiles = getProfiles();

  if (profiles.length === 0) {
    log.error("No profiles configured. Run `switchly add` first.");
    return;
  }

  const choices = profiles.map((p) => ({
    name: p.name,
    value: p.name,
  }));

  const { profile } = await inquirer.prompt([
    {
      type: "list",
      name: "profile",
      message: "Select a profile to bind to this directory:",
      choices,
    },
  ]);

  await bindSet(profile);
}

async function bindRemove(): Promise<void> {
  const cwd = process.cwd();
  const removed = removeBinding(cwd);

  if (removed) {
    log.success(`Removed binding for ${cwd}`);
  } else {
    log.info("No binding found for current directory.");
  }
}

async function bindList(): Promise<void> {
  const bindings = getBindings();
  const entries = Object.entries(bindings);

  if (entries.length === 0) {
    log.info("No directory bindings configured.");
    console.log(chalk.dim("\nRun `switchly bind <profile>` inside a repo to create one."));
    return;
  }

  log.title("Directory Bindings");

  for (const [dirPath, profileName] of entries) {
    const exists = profileExists(profileName);
    const indicator = exists ? chalk.green("●") : chalk.red("●");
    const profileStr = exists ? chalk.white(profileName) : chalk.red(`${profileName} (missing)`);

    console.log(`${indicator} ${profileStr}`);
    console.log(chalk.dim(`    ${dirPath}`));
    console.log();
  }

  console.log(chalk.dim(`${entries.length} binding(s) configured`));
}

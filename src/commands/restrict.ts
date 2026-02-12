import inquirer from "inquirer";
import chalk from "chalk";
import { log } from "../utils/logger.js";
import {
  getProfiles,
  profileExists,
  getRestrictions,
  setRestriction,
  removeRestriction,
  getBindings,
  setBinding,
} from "../services/store.js";
import { autoInstall } from "./auto.js";
import { switchCommand } from "./switch.js";

export async function restrictCommand(
  subcommandOrProfile?: string
): Promise<void> {
  switch (subcommandOrProfile) {
    case "remove":
      return restrictRemove();
    case "list":
    case "ls":
      return restrictList();
    case undefined:
      return restrictInteractive();
    default:
      return restrictSet(subcommandOrProfile);
  }
}

async function restrictSet(profileName: string): Promise<void> {
  if (!profileExists(profileName)) {
    log.error(`Profile "${profileName}" not found.`);
    return;
  }

  const cwd = process.cwd();

  setRestriction(cwd, profileName);
  log.success(`Restricted "${cwd}" to profile "${profileName}"`);
  console.log(
    chalk.dim(
      "\n  Switching to any other profile is blocked in this directory."
    )
  );
  console.log(
    chalk.dim("  Use `switchly use <profile> --force` to override.")
  );

  // Also set a binding so auto-switch works
  const bindings = getBindings();
  if (!bindings[cwd]) {
    setBinding(cwd, profileName);
    console.log(chalk.dim("  A binding was also set for auto-switching."));
  }

  // Auto-install shell hook if not already installed
  await autoInstall();

  // Switch to the restricted profile immediately
  await switchCommand(profileName);
}

async function restrictInteractive(): Promise<void> {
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
      message: "Select a profile to restrict this directory to:",
      choices,
    },
  ]);

  await restrictSet(profile);
}

async function restrictRemove(): Promise<void> {
  const cwd = process.cwd();
  const removed = removeRestriction(cwd);

  if (removed) {
    log.success(`Removed restriction for ${cwd}`);
    console.log(
      chalk.dim("  Profile switching is now allowed in this directory.")
    );
  } else {
    log.info("No restriction found for current directory.");
  }
}

async function restrictList(): Promise<void> {
  const restrictions = getRestrictions();
  const entries = Object.entries(restrictions);

  if (entries.length === 0) {
    log.info("No directory restrictions configured.");
    console.log(
      chalk.dim(
        "\nRun `switchly restrict <profile>` inside a directory to create one."
      )
    );
    return;
  }

  log.title("Directory Restrictions");

  for (const [dirPath, profileName] of entries) {
    const exists = profileExists(profileName);
    const indicator = exists ? chalk.green("●") : chalk.red("●");
    const profileStr = exists
      ? chalk.white(profileName)
      : chalk.red(`${profileName} (missing)`);

    console.log(`${indicator} ${profileStr} ${chalk.yellow("[locked]")}`);
    console.log(chalk.dim(`    ${dirPath}`));
    console.log();
  }

  console.log(chalk.dim(`${entries.length} restriction(s) configured`));
}

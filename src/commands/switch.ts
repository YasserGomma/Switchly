import ora from "ora";
import chalk from "chalk";
import inquirer from "inquirer";
import { log } from "../utils/logger.js";
import {
  getProfiles,
  getProfile,
  setActiveProfile,
  getActiveProfileName,
  addHistoryEvent,
  findRestriction,
} from "../services/store.js";
import { writePromptFile } from "../services/promptFile.js";
import { setGitUser, setSigningConfig, disableSigning } from "../services/git.js";
import { switchGhAuth, isGhInstalled } from "../services/gh.js";

interface SwitchOptions {
  force?: boolean;
}

export async function switchCommand(
  profileName?: string,
  options: SwitchOptions = {}
): Promise<void> {
  const profiles = getProfiles();

  if (profiles.length === 0) {
    log.error("No profiles configured. Run `switchly add` first.");
    return;
  }

  // If no profile specified, prompt for selection
  if (!profileName) {
    const activeProfile = getActiveProfileName();
    const choices = profiles.map((p) => ({
      name: p.name === activeProfile ? `${p.name} (current)` : p.name,
      value: p.name,
    }));

    const answer = await inquirer.prompt([
      {
        type: "list",
        name: "profile",
        message: "Select a profile to switch to:",
        choices,
      },
    ]);
    profileName = answer.profile;
  }

  const profile = getProfile(profileName!);

  if (!profile) {
    log.error(`Profile "${profileName}" not found.`);
    console.log(chalk.dim("\nAvailable profiles:"));
    profiles.forEach((p) => console.log(chalk.dim(`  - ${p.name}`)));
    return;
  }

  // Check for directory restriction
  const cwd = process.cwd();
  const restriction = findRestriction(cwd);
  if (restriction && restriction.profileName !== profileName && !options.force) {
    log.error(
      `This directory is restricted to profile "${restriction.profileName}".`
    );
    console.log(chalk.dim(`  Restricted path: ${restriction.dir}`));
    console.log(
      chalk.dim(
        `  Use --force to override: switchly use ${profileName} --force`
      )
    );
    return;
  }

  const currentProfile = getActiveProfileName();
  if (currentProfile === profileName) {
    log.info(`Already using profile "${profileName}"`);
    return;
  }

  log.title(`Switching to "${profileName}"`);

  // Switch Git config
  const gitSpinner = ora("Updating Git config...").start();
  try {
    await setGitUser(profile.gitName, profile.gitEmail);
    gitSpinner.succeed(`Git config: ${profile.gitName} <${profile.gitEmail}>`);
  } catch (error: any) {
    gitSpinner.fail("Failed to update Git config");
    log.error(error.message);
  }

  // Switch commit signing
  if (profile.signCommits && profile.signingKey) {
    const signingSpinner = ora("Configuring commit signing...").start();
    try {
      await setSigningConfig(
        profile.signingKey,
        profile.signingFormat,
        true
      );
      signingSpinner.succeed(`Signing: ${profile.signingFormat?.toUpperCase()} (${profile.signingKey.split("/").pop()})`);
    } catch (error: any) {
      signingSpinner.fail("Failed to configure signing");
      log.error(error.message);
    }
  } else {
    // Disable signing if not configured for this profile
    try {
      await disableSigning();
    } catch {
      // Ignore errors
    }
  }

  // Switch GitHub CLI auth if token exists
  if (profile.ghToken) {
    const ghInstalled = await isGhInstalled();
    if (ghInstalled) {
      const ghSpinner = ora("Switching GitHub CLI auth...").start();
      try {
        const success = await switchGhAuth(profile.ghToken);
        if (success) {
          ghSpinner.succeed("GitHub CLI authenticated");
        } else {
          ghSpinner.warn("GitHub CLI auth switch failed");
        }
      } catch (error: any) {
        ghSpinner.fail("Failed to switch GitHub CLI auth");
        log.error(error.message);
      }
    } else {
      log.dim("GitHub CLI (gh) not installed, skipping auth switch");
    }
  }

  // Record switch in history
  addHistoryEvent({
    from: currentProfile,
    to: profileName!,
    timestamp: new Date().toISOString(),
    trigger: "manual",
  });

  // Update active profile
  setActiveProfile(profileName!);
  writePromptFile(profileName!);
  console.log();
  log.success(`Switched to profile "${profileName}"`);

  // Show SSH clone hint
  if (profile.sshHost) {
    console.log(chalk.dim("\nFor repos with this profile, use:"));
    console.log(chalk.cyan(`  git clone git@${profile.sshHost}:username/repo.git`));
  }
}

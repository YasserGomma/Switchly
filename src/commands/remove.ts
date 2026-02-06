import inquirer from "inquirer";
import ora from "ora";
import chalk from "chalk";
import { unlink } from "fs/promises";
import { log } from "../utils/logger.js";
import {
  getProfiles,
  getProfile,
  removeProfile,
  getActiveProfileName,
  removeRestrictionsForProfile,
} from "../services/store.js";
import { removeSSHHostConfig, getSSHKeyPath } from "../services/ssh.js";
import { writePromptFile } from "../services/promptFile.js";

interface RemoveOptions {
  force?: boolean;
  keepSsh?: boolean;
}

export async function removeCommand(
  profileName?: string,
  options: RemoveOptions = {}
): Promise<void> {
  const profiles = getProfiles();

  if (profiles.length === 0) {
    log.info("No profiles to remove.");
    return;
  }

  // If no profile specified, prompt for selection
  if (!profileName) {
    const choices = profiles.map((p) => ({
      name: p.name,
      value: p.name,
    }));

    const answer = await inquirer.prompt([
      {
        type: "list",
        name: "profile",
        message: "Select a profile to remove:",
        choices,
      },
    ]);
    profileName = answer.profile;
  }

  const profile = getProfile(profileName!);

  if (!profile) {
    log.error(`Profile "${profileName}" not found.`);
    return;
  }

  // Confirm removal unless --force
  if (!options.force) {
    const { confirm } = await inquirer.prompt([
      {
        type: "confirm",
        name: "confirm",
        message: `Are you sure you want to remove profile "${profileName}"?`,
        default: false,
      },
    ]);

    if (!confirm) {
      log.info("Removal cancelled.");
      return;
    }
  }

  const isActive = getActiveProfileName() === profileName;

  // Remove SSH key and config if not --keep-ssh
  if (!options.keepSsh && profile.sshKeyPath) {
    const sshSpinner = ora("Removing SSH configuration...").start();
    try {
      // Remove SSH config entry
      await removeSSHHostConfig(profileName!);

      // Remove SSH key files
      const keyPath = profile.sshKeyPath || getSSHKeyPath(profileName!);
      try {
        await unlink(keyPath);
        await unlink(`${keyPath}.pub`);
      } catch {
        // Key files might not exist
      }

      sshSpinner.succeed("SSH configuration removed");
    } catch (error: any) {
      sshSpinner.warn("Could not fully remove SSH configuration");
    }
  }

  // Remove profile from store
  const removed = removeProfile(profileName!);

  if (removed) {
    // Clean up restrictions referencing this profile
    const removedRestrictions = removeRestrictionsForProfile(profileName!);
    if (removedRestrictions > 0) {
      log.info(
        `Removed ${removedRestrictions} restriction(s) referencing "${profileName}".`
      );
    }

    writePromptFile(getActiveProfileName());
    log.success(`Profile "${profileName}" removed.`);

    if (isActive) {
      console.log(chalk.yellow("\nThis was your active profile."));
      console.log(chalk.dim("Run `switchly use <profile>` to activate another profile."));
    }
  } else {
    log.error("Failed to remove profile.");
  }
}

import ora from "ora";
import chalk from "chalk";
import { log } from "../utils/logger.js";
import {
  getProfile,
  profileExists,
  renameProfile,
  updateProfile,
} from "../services/store.js";
import { renameSSHHostConfig, renameSSHKey, sshKeyExists, getSSHKeyPath } from "../services/ssh.js";

export async function renameCommand(
  oldName?: string,
  newName?: string
): Promise<void> {
  if (!oldName || !newName) {
    log.error("Usage: switchly rename <old-name> <new-name>");
    return;
  }

  // Validate old profile exists
  const profile = getProfile(oldName);
  if (!profile) {
    log.error(`Profile "${oldName}" not found.`);
    return;
  }

  // Validate new name format
  if (!/^[a-z0-9-_]+$/i.test(newName)) {
    log.error("Profile name can only contain letters, numbers, hyphens, and underscores.");
    return;
  }

  // Validate new name doesn't exist
  if (profileExists(newName)) {
    log.error(`Profile "${newName}" already exists.`);
    return;
  }

  const normalizedNew = newName.toLowerCase();

  log.title(`Rename "${oldName}" -> "${normalizedNew}"`);

  // Rename SSH key files
  if (await sshKeyExists(oldName)) {
    const sshSpinner = ora("Renaming SSH key files...").start();
    try {
      await renameSSHKey(oldName, normalizedNew);
      sshSpinner.succeed("SSH key files renamed");
    } catch (error: any) {
      sshSpinner.warn("Could not rename SSH key files");
    }
  }

  // Rename SSH config host
  const configSpinner = ora("Updating SSH config...").start();
  try {
    await renameSSHHostConfig(oldName, normalizedNew);
    configSpinner.succeed("SSH config updated");
  } catch (error: any) {
    configSpinner.warn("Could not update SSH config");
  }

  // Update profile fields that reference the name
  updateProfile(oldName, {
    sshHost: `github.com-${normalizedNew}`,
    sshKeyPath: getSSHKeyPath(normalizedNew),
  });

  // Rename the profile in store (also updates activeProfile and bindings)
  const renamed = renameProfile(oldName, normalizedNew);

  if (renamed) {
    log.success(`Profile renamed from "${oldName}" to "${normalizedNew}".`);

    console.log("\n" + chalk.dim("When cloning repos with this profile, use:"));
    console.log(chalk.cyan(`  git clone git@github.com-${normalizedNew}:username/repo.git`));
  } else {
    log.error("Failed to rename profile.");
  }
}

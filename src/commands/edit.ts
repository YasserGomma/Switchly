import inquirer from "inquirer";
import chalk from "chalk";
import { log } from "../utils/logger.js";
import {
  getProfiles,
  getProfile,
  updateProfile,
  getActiveProfileName,
} from "../services/store.js";
import { setGitUser, setSigningConfig, disableSigning, listGPGKeys, listSSHKeys } from "../services/git.js";
import { validateToken } from "../services/gh.js";
import ora from "ora";

export async function editCommand(profileName?: string): Promise<void> {
  const profiles = getProfiles();

  if (profiles.length === 0) {
    log.error("No profiles configured. Run `switchly add` first.");
    return;
  }

  // If no profile specified, prompt for selection
  if (!profileName) {
    const activeProfile = getActiveProfileName();
    const choices = profiles.map((p) => ({
      name: p.name === activeProfile ? `${p.name} (active)` : p.name,
      value: p.name,
    }));

    const answer = await inquirer.prompt([
      {
        type: "list",
        name: "profile",
        message: "Select a profile to edit:",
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

  log.title(`Edit Profile: ${profileName}`);
  console.log(chalk.dim("Press Enter to keep current value.\n"));

  const answers = await inquirer.prompt([
    {
      type: "input",
      name: "gitName",
      message: "Git username (user.name):",
      default: profile.gitName,
      validate: (input: string) => (input.trim() ? true : "Git name is required"),
    },
    {
      type: "input",
      name: "gitEmail",
      message: "Git email (user.email):",
      default: profile.gitEmail,
      validate: (input: string) => {
        if (!input.trim()) return "Email is required";
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input)) {
          return "Please enter a valid email address";
        }
        return true;
      },
    },
    {
      type: "confirm",
      name: "updateToken",
      message: profile.ghToken
        ? "Update GitHub token? (current token is set)"
        : "Add GitHub token?",
      default: false,
    },
    {
      type: "password",
      name: "ghToken",
      message: "Enter GitHub Personal Access Token:",
      mask: "*",
      when: (ans: any) => ans.updateToken,
      validate: async (input: string) => {
        if (!input.trim()) return "Token is required";
        const spinner = ora("Validating token...").start();
        const result = await validateToken(input);
        spinner.stop();
        if (!result.valid) {
          return "Invalid token. Please check and try again.";
        }
        console.log(chalk.dim(`  Token valid for user: ${result.user}`));
        return true;
      },
    },
    {
      type: "confirm",
      name: "updateSigning",
      message: profile.signCommits
        ? `Update commit signing? (currently ${profile.signingFormat?.toUpperCase()})`
        : "Configure commit signing?",
      default: false,
    },
    {
      type: "list",
      name: "signingFormat",
      message: "Signing format:",
      choices: [
        { name: "SSH (recommended for GitHub)", value: "ssh" },
        { name: "GPG", value: "gpg" },
        { name: "Disable signing", value: "none" },
      ],
      when: (ans: any) => ans.updateSigning,
    },
    {
      type: "list",
      name: "signingKeyChoice",
      message: "Select signing key:",
      choices: async (ans: any) => {
        const choices: Array<{ name: string; value: string }> = [];

        if (ans.signingFormat === "ssh") {
          const sshKeys = await listSSHKeys();
          sshKeys.forEach((key) => {
            choices.push({ name: key.replace(/^.*\//, ""), value: key });
          });
        } else if (ans.signingFormat === "gpg") {
          const gpgKeys = await listGPGKeys();
          gpgKeys.forEach((key) => {
            choices.push({ name: key, value: key });
          });
        }

        choices.push({ name: "Enter manually", value: "__manual__" });
        return choices;
      },
      when: (ans: any) => ans.updateSigning && ans.signingFormat !== "none",
    },
    {
      type: "input",
      name: "signingKeyManual",
      message: "Enter signing key (GPG key ID or SSH key path):",
      when: (ans: any) => ans.signingKeyChoice === "__manual__",
      validate: (input: string) => (input.trim() ? true : "Signing key is required"),
    },
  ]);

  // Build updates
  const updates: Record<string, any> = {
    gitName: answers.gitName,
    gitEmail: answers.gitEmail,
  };

  if (answers.updateToken && answers.ghToken) {
    updates.ghToken = answers.ghToken;
  }

  if (answers.updateSigning) {
    if (answers.signingFormat === "none") {
      updates.signCommits = false;
      updates.signingKey = undefined;
      updates.signingFormat = undefined;
    } else {
      updates.signCommits = true;
      updates.signingFormat = answers.signingFormat;
      if (answers.signingKeyChoice === "__manual__") {
        updates.signingKey = answers.signingKeyManual;
      } else {
        updates.signingKey = answers.signingKeyChoice;
      }
    }
  }

  updateProfile(profileName!, updates);
  log.success(`Profile "${profileName}" updated.`);

  // Re-apply config if this is the active profile
  if (getActiveProfileName() === profileName) {
    const spinner = ora("Re-applying active profile config...").start();
    try {
      await setGitUser(updates.gitName || profile.gitName, updates.gitEmail || profile.gitEmail);

      if (updates.signCommits === false) {
        await disableSigning();
      } else if (updates.signCommits && updates.signingKey) {
        await setSigningConfig(updates.signingKey, updates.signingFormat, true);
      }

      spinner.succeed("Active profile config updated");
    } catch (error: any) {
      spinner.fail("Failed to re-apply config");
      log.error(error.message);
    }
  }
}

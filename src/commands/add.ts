import inquirer from "inquirer";
import ora from "ora";
import chalk from "chalk";
import { log } from "../utils/logger.js";
import { addProfile, profileExists } from "../services/store.js";
import { generateSSHKey, addSSHHostConfig, sshKeyExists, getSSHKeyPath } from "../services/ssh.js";
import { validateToken } from "../services/gh.js";
import { listGPGKeys, listSSHKeys } from "../services/git.js";
import type { Profile } from "../types/index.js";

interface AddOptions {
  name?: string;
  email?: string;
  gitName?: string;
  skipSsh?: boolean;
  skipGh?: boolean;
  skipSigning?: boolean;
}

export async function addCommand(options: AddOptions): Promise<void> {
  log.title("Add New GitHub Profile");

  // Interactive prompts for missing options
  const answers = await inquirer.prompt([
    {
      type: "input",
      name: "name",
      message: "Profile name (e.g., personal, work):",
      default: options.name,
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
      default: options.gitName,
      validate: (input: string) => (input.trim() ? true : "Git name is required"),
    },
    {
      type: "input",
      name: "gitEmail",
      message: "Git email (user.email):",
      default: options.email,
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
      name: "generateSsh",
      message: "Generate new SSH key for this profile?",
      default: !options.skipSsh,
      when: !options.skipSsh,
    },
    {
      type: "confirm",
      name: "addGhToken",
      message: "Add GitHub CLI (gh) token for this profile?",
      default: !options.skipGh,
      when: !options.skipGh,
    },
    {
      type: "password",
      name: "ghToken",
      message: "Enter GitHub Personal Access Token:",
      mask: "*",
      when: (ans: any) => ans.addGhToken,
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
      name: "setupSigning",
      message: "Configure commit signing for this profile?",
      default: false,
      when: !options.skipSigning,
    },
    {
      type: "list",
      name: "signingFormat",
      message: "Signing format:",
      choices: [
        { name: "SSH (recommended for GitHub)", value: "ssh" },
        { name: "GPG", value: "gpg" },
      ],
      when: (ans: any) => ans.setupSigning,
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
          if (ans.generateSsh) {
            choices.unshift({
              name: "(Use the SSH key generated above)",
              value: "__generated__"
            });
          }
        } else {
          const gpgKeys = await listGPGKeys();
          gpgKeys.forEach((key) => {
            choices.push({ name: key, value: key });
          });
        }

        choices.push({ name: "Enter manually", value: "__manual__" });
        return choices;
      },
      when: (ans: any) => ans.setupSigning,
    },
    {
      type: "input",
      name: "signingKeyManual",
      message: "Enter signing key (GPG key ID or SSH key path):",
      when: (ans: any) => ans.signingKeyChoice === "__manual__",
      validate: (input: string) => (input.trim() ? true : "Signing key is required"),
    },
  ]);

  const profileName = answers.name.toLowerCase();
  let sshKeyPath = "";
  let sshHost = "";
  let publicKey = "";

  // Generate SSH key if requested
  if (answers.generateSsh) {
    const spinner = ora("Generating SSH key...").start();

    try {
      // Check if key already exists
      if (await sshKeyExists(profileName)) {
        spinner.warn("SSH key already exists for this profile name");
      } else {
        const result = await generateSSHKey(answers.gitEmail, profileName);
        sshKeyPath = result.privateKey;
        publicKey = result.publicKey;
        spinner.succeed("SSH key generated");
      }

      // Add SSH config
      const configSpinner = ora("Updating SSH config...").start();
      sshHost = await addSSHHostConfig(profileName, sshKeyPath || `~/.ssh/switchly_${profileName}`);
      configSpinner.succeed("SSH config updated");

      // Show public key
      if (publicKey) {
        console.log("\n" + chalk.yellow("Add this public key to your GitHub account:"));
        console.log(chalk.cyan("https://github.com/settings/ssh/new"));
        console.log("\n" + chalk.dim("─".repeat(60)));
        console.log(publicKey);
        console.log(chalk.dim("─".repeat(60)) + "\n");
      }
    } catch (error: any) {
      spinner.fail("Failed to generate SSH key");
      log.error(error.message);
      return;
    }
  }

  // Determine signing key
  let signingKey: string | undefined;
  if (answers.setupSigning) {
    if (answers.signingKeyChoice === "__generated__") {
      // Use the SSH key generated above
      signingKey = sshKeyPath || getSSHKeyPath(profileName);
    } else if (answers.signingKeyChoice === "__manual__") {
      signingKey = answers.signingKeyManual;
    } else {
      signingKey = answers.signingKeyChoice;
    }
  }

  // Create profile
  const profile: Profile = {
    name: profileName,
    gitName: answers.gitName,
    gitEmail: answers.gitEmail,
    sshKeyPath: sshKeyPath || "",
    sshHost: sshHost || `github.com-${profileName}`,
    ghToken: answers.ghToken,
    signingKey,
    signingFormat: answers.signingFormat,
    signCommits: answers.setupSigning || false,
    createdAt: new Date().toISOString(),
  };

  addProfile(profile);
  log.success(`Profile "${profileName}" created successfully!`);

  console.log("\n" + chalk.dim("To switch to this profile, run:"));
  console.log(chalk.cyan(`  switchly use ${profileName}`));

  if (sshHost) {
    console.log("\n" + chalk.dim("When cloning repos with this profile, use:"));
    console.log(chalk.cyan(`  git clone git@${sshHost}:username/repo.git`));
  }
}

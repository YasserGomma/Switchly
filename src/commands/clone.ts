import inquirer from "inquirer";
import ora from "ora";
import chalk from "chalk";
import { log } from "../utils/logger.js";
import { getProfile, profileExists, addProfile } from "../services/store.js";
import { generateSSHKey, addSSHHostConfig, sshKeyExists } from "../services/ssh.js";
import type { Profile } from "../types/index.js";

export async function cloneCommand(
  sourceName?: string,
  newName?: string
): Promise<void> {
  // Prompt for source if not given
  if (!sourceName) {
    log.error("Usage: switchly clone <source-profile> <new-name>");
    return;
  }

  const source = getProfile(sourceName);
  if (!source) {
    log.error(`Source profile "${sourceName}" not found.`);
    return;
  }

  // Prompt for new name if not given
  if (!newName) {
    const answer = await inquirer.prompt([
      {
        type: "input",
        name: "newName",
        message: "New profile name:",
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
    ]);
    newName = answer.newName;
  } else {
    // Validate provided name
    if (!/^[a-z0-9-_]+$/i.test(newName)) {
      log.error("Profile name can only contain letters, numbers, hyphens, and underscores");
      return;
    }
    if (profileExists(newName)) {
      log.error(`Profile "${newName}" already exists.`);
      return;
    }
  }

  const cloneName = newName!.toLowerCase();

  log.title(`Clone "${sourceName}" -> "${cloneName}"`);
  console.log(chalk.dim("Modify values or press Enter to keep from source.\n"));

  const answers = await inquirer.prompt([
    {
      type: "input",
      name: "gitName",
      message: "Git username (user.name):",
      default: source.gitName,
      validate: (input: string) => (input.trim() ? true : "Git name is required"),
    },
    {
      type: "input",
      name: "gitEmail",
      message: "Git email (user.email):",
      default: source.gitEmail,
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
      default: true,
    },
    {
      type: "confirm",
      name: "keepToken",
      message: "Copy GitHub token from source profile?",
      default: false,
      when: () => !!source.ghToken,
    },
    {
      type: "confirm",
      name: "keepSigning",
      message: `Copy signing config from source (${source.signingFormat?.toUpperCase()})?`,
      default: false,
      when: () => !!source.signCommits && !!source.signingKey,
    },
  ]);

  let sshKeyPath = "";
  let sshHost = "";
  let publicKey = "";

  // Generate SSH key if requested
  if (answers.generateSsh) {
    const spinner = ora("Generating SSH key...").start();
    try {
      if (await sshKeyExists(cloneName)) {
        spinner.warn("SSH key already exists for this profile name");
        sshKeyPath = "";
      } else {
        const result = await generateSSHKey(answers.gitEmail, cloneName);
        sshKeyPath = result.privateKey;
        publicKey = result.publicKey;
        spinner.succeed("SSH key generated");
      }

      const configSpinner = ora("Updating SSH config...").start();
      sshHost = await addSSHHostConfig(cloneName, sshKeyPath || `~/.ssh/switchly_${cloneName}`);
      configSpinner.succeed("SSH config updated");

      if (publicKey) {
        console.log("\n" + chalk.yellow("Add this public key to your GitHub account:"));
        console.log(chalk.cyan("https://github.com/settings/ssh/new"));
        console.log("\n" + chalk.dim("-".repeat(60)));
        console.log(publicKey);
        console.log(chalk.dim("-".repeat(60)) + "\n");
      }
    } catch (error: any) {
      spinner.fail("Failed to generate SSH key");
      log.error(error.message);
      return;
    }
  }

  const profile: Profile = {
    name: cloneName,
    gitName: answers.gitName,
    gitEmail: answers.gitEmail,
    sshKeyPath: sshKeyPath || "",
    sshHost: sshHost || `github.com-${cloneName}`,
    ghToken: answers.keepToken ? source.ghToken : undefined,
    signingKey: answers.keepSigning ? source.signingKey : undefined,
    signingFormat: answers.keepSigning ? source.signingFormat : undefined,
    signCommits: answers.keepSigning ? source.signCommits : false,
    createdAt: new Date().toISOString(),
  };

  addProfile(profile);
  log.success(`Profile "${cloneName}" created (cloned from "${sourceName}").`);

  console.log("\n" + chalk.dim("To switch to this profile, run:"));
  console.log(chalk.cyan(`  switchly use ${cloneName}`));

  if (sshHost) {
    console.log("\n" + chalk.dim("When cloning repos with this profile, use:"));
    console.log(chalk.cyan(`  git clone git@${sshHost}:username/repo.git`));
  }
}

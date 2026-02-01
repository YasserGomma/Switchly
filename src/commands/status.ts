import chalk from "chalk";
import ora from "ora";
import { log } from "../utils/logger.js";
import { getActiveProfile, getProfiles, getConfigPath } from "../services/store.js";
import { getCurrentGitUser, getSigningConfig } from "../services/git.js";
import { isGhInstalled, getGhAuthStatus } from "../services/gh.js";
import { testSSHConnection } from "../services/ssh.js";

interface StatusOptions {
  verbose?: boolean;
}

export async function statusCommand(options: StatusOptions = {}): Promise<void> {
  const activeProfile = getActiveProfile();
  const profiles = getProfiles();

  log.title("GitHub Account Status");

  // Active profile
  if (activeProfile) {
    console.log(chalk.green("● Active Profile:"), chalk.bold(activeProfile.name));
    console.log(chalk.dim(`  Git Name:  ${activeProfile.gitName}`));
    console.log(chalk.dim(`  Git Email: ${activeProfile.gitEmail}`));

    if (activeProfile.sshHost) {
      console.log(chalk.dim(`  SSH Host:  ${activeProfile.sshHost}`));
    }

    if (activeProfile.signCommits && activeProfile.signingKey) {
      const keyName = activeProfile.signingKey.split("/").pop();
      console.log(chalk.dim(`  Signing:   ${activeProfile.signingFormat?.toUpperCase()} (${keyName})`));
    }
  } else {
    console.log(chalk.yellow("○ No active profile"));
  }

  console.log();

  // Current Git config (actual values)
  const gitUser = await getCurrentGitUser();
  console.log(chalk.cyan("Git Configuration (Global):"));
  console.log(chalk.dim(`  user.name:  ${gitUser.name || "(not set)"}`));
  console.log(chalk.dim(`  user.email: ${gitUser.email || "(not set)"}`));

  // Check if Git config matches active profile
  if (activeProfile) {
    const nameMatches = gitUser.name === activeProfile.gitName;
    const emailMatches = gitUser.email === activeProfile.gitEmail;

    if (!nameMatches || !emailMatches) {
      console.log(chalk.yellow("\n⚠ Git config doesn't match active profile!"));
      console.log(chalk.dim("  Run `switchly use " + activeProfile.name + "` to sync."));
    }
  }

  console.log();

  // Commit signing status
  const signingConfig = await getSigningConfig();
  console.log(chalk.cyan("Commit Signing:"));
  if (signingConfig.signCommits) {
    const keyName = signingConfig.signingKey?.split("/").pop() || signingConfig.signingKey;
    console.log(chalk.green(`  ✓ Enabled (${signingConfig.signingFormat || "gpg"})`));
    console.log(chalk.dim(`  Key: ${keyName || "(not set)"}`));
  } else {
    console.log(chalk.dim("  Disabled"));
  }

  console.log();

  // GitHub CLI status
  const ghInstalled = await isGhInstalled();
  console.log(chalk.cyan("GitHub CLI (gh):"));

  if (ghInstalled) {
    const ghStatus = await getGhAuthStatus();
    if (ghStatus.authenticated) {
      console.log(chalk.green(`  ✓ Authenticated as ${ghStatus.user}`));
    } else {
      console.log(chalk.yellow("  ○ Not authenticated"));
    }
  } else {
    console.log(chalk.dim("  Not installed"));
  }

  // SSH connection test (if verbose or active profile has SSH)
  if (options.verbose && activeProfile?.sshHost) {
    console.log();
    console.log(chalk.cyan("SSH Connection Test:"));
    const spinner = ora(`Testing ${activeProfile.sshHost}...`).start();

    const sshWorks = await testSSHConnection(activeProfile.sshHost);
    if (sshWorks) {
      spinner.succeed(chalk.green(`SSH connection to ${activeProfile.sshHost} working`));
    } else {
      spinner.fail(chalk.red(`SSH connection to ${activeProfile.sshHost} failed`));
      console.log(chalk.dim("  Make sure you've added the public key to GitHub."));
    }
  }

  // Profile count
  console.log();
  console.log(chalk.dim(`${profiles.length} profile(s) configured`));

  if (options.verbose) {
    console.log(chalk.dim(`Config file: ${getConfigPath()}`));
  }
}

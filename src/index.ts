#!/usr/bin/env node

import { Command } from "commander";
import { addCommand } from "./commands/add.js";
import { listCommand } from "./commands/list.js";
import { switchCommand } from "./commands/switch.js";
import { removeCommand } from "./commands/remove.js";
import { statusCommand } from "./commands/status.js";
import { keysCommand } from "./commands/keys.js";

const program = new Command();

program
  .name("switchly")
  .description("Switch between multiple GitHub accounts easily")
  .version("1.0.0");

program
  .command("add")
  .description("Add a new GitHub profile")
  .option("-n, --name <name>", "Profile name")
  .option("-e, --email <email>", "Git email")
  .option("-u, --git-name <name>", "Git username")
  .option("--skip-ssh", "Skip SSH key generation")
  .option("--skip-gh", "Skip GitHub CLI token setup")
  .action(addCommand);

program
  .command("list")
  .alias("ls")
  .description("List all configured profiles")
  .action(listCommand);

program
  .command("use [profile]")
  .alias("switch")
  .description("Switch to a GitHub profile")
  .action(switchCommand);

program
  .command("remove [profile]")
  .alias("rm")
  .description("Remove a GitHub profile")
  .option("-f, --force", "Skip confirmation prompt")
  .option("--keep-ssh", "Keep SSH keys when removing profile")
  .action(removeCommand);

program
  .command("status")
  .description("Show current profile and configuration status")
  .option("-v, --verbose", "Show detailed information including SSH test")
  .action(statusCommand);

program
  .command("keys")
  .description("List all SSH keys on this machine")
  .action(keysCommand);

// Default to status if no command given
program
  .action(() => {
    statusCommand();
  });

program.parse();

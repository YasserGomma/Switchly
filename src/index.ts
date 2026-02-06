#!/usr/bin/env node

import { Command } from "commander";
import { addCommand } from "./commands/add.js";
import { listCommand } from "./commands/list.js";
import { switchCommand } from "./commands/switch.js";
import { removeCommand } from "./commands/remove.js";
import { statusCommand } from "./commands/status.js";
import { keysCommand } from "./commands/keys.js";
import { editCommand } from "./commands/edit.js";
import { cloneCommand } from "./commands/clone.js";
import { initCommand } from "./commands/init.js";
import { renameCommand } from "./commands/rename.js";
import { exportCommand } from "./commands/export.js";
import { importCommand } from "./commands/import.js";
import { autoCommand } from "./commands/auto.js";
import { bindCommand } from "./commands/bind.js";
import { guardCommand } from "./commands/guard.js";
import { restrictCommand } from "./commands/restrict.js";
import { logCommand } from "./commands/log.js";
import { promptCommand } from "./commands/prompt.js";

const program = new Command();

program
  .name("switchly")
  .description("Switch between multiple GitHub accounts easily")
  .version("1.0.4");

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
  .option("-f, --force", "Override directory restrictions")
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

// ============================================
// New commands
// ============================================

program
  .command("edit [profile]")
  .description("Edit an existing profile")
  .action(editCommand);

program
  .command("clone <source> [new-name]")
  .description("Clone an existing profile")
  .action(cloneCommand);

program
  .command("init")
  .description("Create a profile from existing Git/SSH configuration")
  .action(initCommand);

program
  .command("rename <old-name> <new-name>")
  .description("Rename a profile")
  .action(renameCommand);

program
  .command("export [file]")
  .description("Export profiles to a JSON file")
  .option("--include-tokens", "Include GitHub tokens in export")
  .action(exportCommand);

program
  .command("import <file>")
  .description("Import profiles from a JSON file")
  .option("--merge", "Auto-skip existing profiles")
  .option("--overwrite", "Auto-overwrite existing profiles")
  .action(importCommand);

const autoCmd = program
  .command("auto [subcommand] [profile]")
  .description("Directory-based auto-switching")
  .option("-q, --quiet", "Suppress output (for shell hooks)")
  .action((subcommand, profile, options) => {
    return autoCommand(subcommand, profile, options);
  });

program
  .command("bind [profile-or-subcommand]")
  .description("Bind a profile to the current directory")
  .action(bindCommand);

program
  .command("restrict [profile-or-subcommand]")
  .alias("lock")
  .description("Restrict a directory to a specific profile (blocks switching)")
  .action(restrictCommand);

program
  .command("guard [subcommand]")
  .description("Git hook profile guard")
  .option("--strict", "Always block on mismatch (no prompt)")
  .action(guardCommand);

program
  .command("log")
  .description("Show profile switch history")
  .option("-n, --number <count>", "Number of entries to show", "20")
  .option("--clear", "Clear switch history")
  .action(logCommand);

program
  .command("prompt")
  .description("Print active profile name for use in shell prompt (e.g. PS1='[$(switchly prompt)] %# ')")
  .action(promptCommand);

// Default to status if no command given
program
  .action(() => {
    statusCommand();
  });

program.parse();

import chalk from "chalk";
import { log } from "../utils/logger.js";
import { getHistory, clearHistory } from "../services/store.js";

interface LogOptions {
  number?: string;
  clear?: boolean;
}

export async function logCommand(options: LogOptions = {}): Promise<void> {
  if (options.clear) {
    clearHistory();
    log.success("Switch history cleared.");
    return;
  }

  const limit = parseInt(options.number || "20", 10);
  const history = getHistory();

  if (history.length === 0) {
    log.info("No switch history yet.");
    console.log(chalk.dim("\nHistory is recorded when you switch profiles."));
    return;
  }

  log.title("Switch History");

  // Show most recent first, limited
  const entries = history.slice(-limit).reverse();

  for (const event of entries) {
    const date = new Date(event.timestamp);
    const dateStr = date.toLocaleString("en-US", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });

    const from = event.from || "(none)";
    const triggerLabel =
      event.trigger === "manual"
        ? chalk.blue("manual")
        : event.trigger === "auto"
        ? chalk.cyan("auto")
        : chalk.magenta("bind");

    console.log(
      chalk.dim(`[${dateStr}]`) +
        ` ${chalk.white(from)} ${chalk.dim("->")} ${chalk.green(event.to)} ` +
        chalk.dim(`(${triggerLabel}${chalk.dim(")")}`)
    );
  }

  console.log();
  console.log(chalk.dim(`Showing ${entries.length} of ${history.length} event(s)`));
}

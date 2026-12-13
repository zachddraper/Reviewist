#!/usr/bin/env node
// Entry point for the `reviewist` command. Hides Node's notice that its built-in SQLite is
// experimental, then loads the commands.
process.removeAllListeners("warning");
process.on("warning", (w) => {
  if (w.name === "ExperimentalWarning" && /SQLite/i.test(w.message)) return;
  console.warn(`${w.name}: ${w.message}`);
});

const { main } = await import("./commands.ts");
process.exitCode = await main(process.argv.slice(2));

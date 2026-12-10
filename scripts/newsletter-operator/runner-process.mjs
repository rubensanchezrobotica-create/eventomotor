import { spawnSync } from "node:child_process";
import { GateError } from "./core.mjs";

export function runChildOnce(executable, args, options) {
  const result = spawnSync(executable, args, { ...options, windowsHide: true });
  if (result.error || result.status !== 0 || result.signal) {
    // A provider or database write may already have succeeded. Never run the
    // child again, and never leak stderr or the child's environment here.
    throw new GateError("edition_runner_failed_or_uncertain_no_retry");
  }
  return result.stdout.trim();
}

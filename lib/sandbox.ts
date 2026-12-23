import { Sandbox } from "@vercel/sandbox";

/**
 * One named, persistent sandbox backs the admin agent's computation and its
 * memory. When the sandbox stops, its filesystem is snapshotted; the next
 * `getOrCreate` resumes from that snapshot, so files survive across
 * conversations. Each deployment environment gets its own sandbox so local
 * experiments don't leak into production memory.
 */
export const SANDBOX_NAME = `admin-agent-${process.env.VERCEL_ENV ?? "development"}`;

export const SANDBOX_ROOT = "/vercel/sandbox";
export const MEMORY_PATH = `${SANDBOX_ROOT}/memories.md`;
export const DATA_DIR = `${SANDBOX_ROOT}/data`;
export const SCRIPTS_DIR = `${SANDBOX_ROOT}/scripts`;

export async function getAdminSandbox() {
  return Sandbox.getOrCreate({
    name: SANDBOX_NAME,
    timeout: 30 * 60 * 1000,
    // Commands only need data the tools already fetched; no outbound access.
    networkPolicy: "deny-all",
    // Memory must outlive idle periods, so keep the latest snapshots indefinitely.
    snapshotExpiration: 0,
    keepLastSnapshots: { count: 3, expiration: 0 },
    onCreate: async (sandbox) => {
      await sandbox.runCommand("mkdir", ["-p", DATA_DIR, SCRIPTS_DIR]);
    },
  });
}

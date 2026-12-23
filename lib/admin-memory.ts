import { ADMIN_PASSWORD } from "@/lib/admin-auth";
import { getAdminSandbox, MEMORY_PATH } from "@/lib/sandbox";

const MEMORY_HEADER = "# Admin agent memory\n";
/** Upper bound on memory injected into the system prompt. */
const MAX_MEMORY_CHARS = 16_000;

export type MemoryCategory = "preference" | "correction" | "business_context";

export type LoadedMemory =
  | { status: "ok"; content: string }
  | { status: "empty" }
  | { status: "unavailable" };

export async function readMemory(): Promise<LoadedMemory> {
  try {
    const sandbox = await getAdminSandbox();
    const buffer = await sandbox.readFileToBuffer({ path: MEMORY_PATH });
    const content = buffer?.toString("utf8").trim();
    if (!content || content === MEMORY_HEADER.trim()) return { status: "empty" };
    return {
      status: "ok",
      // Keep the newest entries if the file has grown past the budget.
      content:
        content.length > MAX_MEMORY_CHARS
          ? content.slice(-MAX_MEMORY_CHARS)
          : content,
    };
  } catch (err) {
    console.error("[admin-memory] could not read memory", err);
    return { status: "unavailable" };
  }
}

/** Rejects notes that would persist a credential into the sandbox. */
export function containsSecret(text: string): boolean {
  const haystack = text.toLowerCase();
  const secrets = [ADMIN_PASSWORD, process.env.BYPASS_SECRET];
  return secrets.some(
    (secret) => !!secret && haystack.includes(secret.toLowerCase()),
  );
}

export async function appendMemory(
  category: MemoryCategory,
  note: string,
  savedOn: string,
): Promise<void> {
  const sandbox = await getAdminSandbox();
  const existing = await sandbox.readFileToBuffer({ path: MEMORY_PATH });
  const current = existing?.toString("utf8") || MEMORY_HEADER;
  const line = `- [${category}] ${note.replace(/\s+/g, " ").trim()} (saved ${savedOn})\n`;
  const next = current.endsWith("\n") ? current + line : `${current}\n${line}`;
  await sandbox.writeFiles([{ path: MEMORY_PATH, content: next }]);
}

import { createModelCallToUIChunkTransform } from "@ai-sdk/workflow";
import {
  createUIMessageStreamResponse,
  safeValidateUIMessages,
  type UIMessage,
} from "ai";
import { getRun } from "workflow/api";

const MAX_BODY_BYTES = 1_000_000;
const MAX_MESSAGES = 50;

function jsonError(status: number, error: string) {
  return Response.json({ error }, { status });
}

/**
 * Parses and validates the `{ messages }` body that `useChat` posts. Only the
 * most recent messages are kept so long conversations stay within budget.
 */
export async function readChatMessages(
  req: Request,
): Promise<{ messages: UIMessage[] } | { response: Response }> {
  const raw = await req.text();
  if (raw.length > MAX_BODY_BYTES) {
    return { response: jsonError(413, "Conversation is too long.") };
  }

  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return { response: jsonError(400, "Invalid JSON body.") };
  }

  const result = await safeValidateUIMessages({
    messages: (body as { messages?: unknown } | null)?.messages,
  });
  if (!result.success) {
    return { response: jsonError(400, "Invalid chat messages.") };
  }

  let messages = result.data.slice(-MAX_MESSAGES);
  const firstUser = messages.findIndex((m) => m.role === "user");
  messages = firstUser === -1 ? [] : messages.slice(firstUser);
  if (messages.at(-1)?.role !== "user") {
    return { response: jsonError(400, "The last message must be from the user.") };
  }
  return { messages };
}

/**
 * Re-attaches a client to a running (or finished) chat workflow's durable
 * stream. `startIndex` is the number of UI chunks the client already has; the
 * run is replayed from the start and those chunks are skipped, so the reply
 * continues without duplicate output.
 */
export async function resumeChatStream(
  request: Request,
  runId: string,
  workflowFunctionName: string,
) {
  if (!/^[\w-]{1,128}$/.test(runId)) {
    return jsonError(400, "Invalid run id.");
  }

  const run = getRun(runId);
  let workflowName: string;
  try {
    if (!(await run.exists)) return jsonError(404, "Run not found.");
    workflowName = await run.workflowName;
  } catch {
    return jsonError(404, "Run not found.");
  }
  // Keep the shopping and admin conversations isolated: a run id from one
  // agent can't be replayed through the other agent's endpoint.
  if (!new RegExp(`(^|\\W)${workflowFunctionName}$`).test(workflowName)) {
    return jsonError(404, "Run not found.");
  }

  const startIndexParam = new URL(request.url).searchParams.get("startIndex");
  const parsed = startIndexParam ? Number.parseInt(startIndexParam, 10) : 0;
  const uiStartIndex = Number.isFinite(parsed) && parsed > 0 ? parsed : 0;

  const readable = run
    .getReadable({ startIndex: 0 })
    .pipeThrough(createModelCallToUIChunkTransform({ uiStartIndex }));

  return createUIMessageStreamResponse({ stream: readable });
}

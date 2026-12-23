import { createModelCallToUIChunkTransform } from "@ai-sdk/workflow";
import { createUIMessageStreamResponse } from "ai";
import { start } from "workflow/api";
import { isAdminRequest } from "@/lib/admin-auth";
import { readChatMessages } from "@/lib/chat-request";
import { adminChatFlow } from "@/lib/workflows/admin-chat-flow";

export async function POST(req: Request) {
  // proxy.ts already gates /api/admin/*; check again so the route is safe on its own.
  if (!isAdminRequest(req)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const parsed = await readChatMessages(req);
  if ("response" in parsed) return parsed.response;

  const run = await start(adminChatFlow, [parsed.messages]);
  return createUIMessageStreamResponse({
    stream: run.readable.pipeThrough(createModelCallToUIChunkTransform()),
    headers: { "x-workflow-run-id": run.runId },
  });
}

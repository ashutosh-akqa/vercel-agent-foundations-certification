import { WorkflowAgent, type ModelCallStreamPart } from "@ai-sdk/workflow";
import { convertToModelMessages, isStepCount, type UIMessage } from "ai";
import { getWritable } from "workflow";
import {
  ADMIN_MAX_STEPS,
  ADMIN_MODEL,
  buildAdminInstructions,
} from "@/lib/admin-agent";
import { readMemory } from "@/lib/admin-memory";
import { adminTools } from "@/lib/admin-tools";

/**
 * Durable admin conversation. Memory is read from the sandbox at the start of
 * every run and folded into the system prompt; model calls and tool calls are
 * workflow steps, so transient failures retry and interrupted runs resume.
 */
export async function adminChatFlow(messages: UIMessage[]) {
  "use workflow";

  const memory = await loadMemoryStep();
  // Deterministic inside a workflow: fixed at the run's start, stable on replay.
  const today = new Date().toISOString().slice(0, 10);

  const agent = new WorkflowAgent({
    model: ADMIN_MODEL,
    instructions: buildAdminInstructions(memory, today),
    tools: adminTools,
    stopWhen: isStepCount(ADMIN_MAX_STEPS),
  });

  await agent.stream({
    messages: await convertToModelMessages(messages),
    writable: getWritable<ModelCallStreamPart>(),
  });
}

async function loadMemoryStep() {
  "use step";
  return readMemory();
}

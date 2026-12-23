import { WorkflowAgent, type ModelCallStreamPart } from "@ai-sdk/workflow";
import { convertToModelMessages, isStepCount, type UIMessage } from "ai";
import { getWritable } from "workflow";
import {
  SHOPPING_MAX_STEPS,
  SHOPPING_MODEL,
  shoppingInstructions,
} from "@/lib/agent";
import { shoppingTools } from "@/lib/tools";

/**
 * Durable shopping conversation. Every model call and tool call inside the
 * agent loop is a workflow step: transient failures are retried, and if the
 * function is interrupted the run resumes from its event log instead of
 * starting over. The reply is written to the run's durable stream, which
 * clients can re-attach to after a refresh.
 */
export async function chatFlow(messages: UIMessage[]) {
  "use workflow";

  const agent = new WorkflowAgent({
    model: SHOPPING_MODEL,
    instructions: shoppingInstructions,
    tools: shoppingTools,
    stopWhen: isStepCount(SHOPPING_MAX_STEPS),
  });

  await agent.stream({
    messages: await convertToModelMessages(messages),
    writable: getWritable<ModelCallStreamPart>(),
  });
}

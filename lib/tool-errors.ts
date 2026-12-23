import { ApiRequestError } from "@/lib/api";

export type ToolFailureCode = "NOT_FOUND" | "INVALID_REQUEST" | "UNAVAILABLE";

export interface ToolFailure {
  error: string;
  code: ToolFailureCode;
}

/**
 * Turns a store API failure into a tool result the agent can explain.
 *
 * Permanent failures (missing records, rejected input) are returned as data so
 * the model can tell the user what went wrong. Transient failures (network
 * errors, 408/429, 5xx) are re-thrown: every tool runs inside a `"use step"`,
 * so throwing makes Workflow retry it, and once retries run out the agent
 * receives the message as a tool error. Messages never include request URLs,
 * because those carry the protection-bypass secret.
 */
export function toToolFailure(err: unknown, what: string): ToolFailure {
  if (err instanceof ApiRequestError) {
    if (err.status === 404) {
      return { code: "NOT_FOUND", error: err.message };
    }
    if (err.status === 401 || err.status === 403) {
      console.error(`[tools] ${what}: store API rejected credentials`);
      return {
        code: "UNAVAILABLE",
        error: `${what} is unavailable right now.`,
      };
    }
    if (
      err.status >= 400 &&
      err.status < 500 &&
      err.status !== 408 &&
      err.status !== 429
    ) {
      return { code: "INVALID_REQUEST", error: err.message };
    }
  } else {
    console.error(`[tools] ${what}: unexpected error`, err);
  }
  throw new Error(
    `${what} is temporarily unavailable. Please try again in a moment.`,
  );
}

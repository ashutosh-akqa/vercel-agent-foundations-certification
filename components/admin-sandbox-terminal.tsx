"use client";

import { SquareTerminal } from "lucide-react";
import { Shimmer } from "@/components/ai-elements/shimmer";
import type { BashToolInvocation } from "@/lib/admin-agent";
import { cn } from "@/lib/utils";

function statusOf(invocation: BashToolInvocation) {
  if (invocation.state === "output-error") {
    return { label: "Couldn't run", tone: "error" as const };
  }
  if (invocation.state === "output-available") {
    return invocation.output.exitCode === 0
      ? { label: "Done", tone: "ok" as const }
      : {
          label: `Failed (exit ${invocation.output.exitCode})`,
          tone: "error" as const,
        };
  }
  return { label: "Running…", tone: "running" as const };
}

export function AdminSandboxTerminal({
  invocation,
}: {
  invocation: BashToolInvocation;
}) {
  const command = invocation.input?.command ?? "";
  const status = statusOf(invocation);
  const output =
    invocation.state === "output-available" ? invocation.output : undefined;

  return (
    <section
      aria-label="Sandbox command"
      className="overflow-hidden rounded-lg border border-neutral-800 bg-neutral-950 font-mono text-xs text-neutral-200"
    >
      <header className="flex items-center justify-between gap-2 border-b border-neutral-800 bg-neutral-900 px-3 py-1.5">
        <span className="flex items-center gap-1.5 text-neutral-400">
          <SquareTerminal className="size-3.5" aria-hidden="true" />
          Sandbox
        </span>
        <span
          role="status"
          className={cn(
            "font-sans text-[11px]",
            status.tone === "ok" && "text-green-400",
            status.tone === "error" && "text-red-400",
          )}
        >
          {status.tone === "running" ? (
            <Shimmer as="span" className="text-[11px]">
              Running…
            </Shimmer>
          ) : (
            status.label
          )}
        </span>
      </header>
      <pre
        tabIndex={0}
        aria-label="Command"
        className="max-h-48 overflow-auto whitespace-pre-wrap break-words px-3 py-2 text-neutral-100"
      >
        <span className="select-none text-neutral-500">$ </span>
        {command}
      </pre>
      {output && (output.stdout || output.stderr) && (
        <div className="border-t border-neutral-800">
          {output.stdout && (
            <pre
              tabIndex={0}
              aria-label="Output"
              className="max-h-72 overflow-auto whitespace-pre-wrap break-words px-3 py-2 text-neutral-300"
            >
              {output.stdout}
            </pre>
          )}
          {output.stderr && (
            <pre
              tabIndex={0}
              aria-label="Errors"
              className="max-h-48 overflow-auto whitespace-pre-wrap break-words px-3 py-2 text-red-400"
            >
              {output.stderr}
            </pre>
          )}
        </div>
      )}
      {invocation.state === "output-error" && (
        <p role="alert" className="border-t border-neutral-800 px-3 py-2 font-sans text-red-400">
          {invocation.errorText}
        </p>
      )}
    </section>
  );
}

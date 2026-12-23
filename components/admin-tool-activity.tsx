"use client";

import { AlertCircle, BookmarkCheck, Database } from "lucide-react";
import type { ToolUIPart } from "ai";
import { Shimmer } from "@/components/ai-elements/shimmer";
import type { SaveMemoryToolInvocation } from "@/lib/admin-agent";

const dateFormat = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

function formatRange(range?: { from?: string; to?: string }) {
  if (!range?.from || !range.to) return null;
  return `${dateFormat.format(new Date(range.from))} – ${dateFormat.format(new Date(range.to))}`;
}

const RUNNING_LABELS: Record<string, string> = {
  getSupportTickets: "Reading support tickets…",
  getReturnsHistory: "Reading returns history…",
  getInventoryStock: "Checking inventory…",
  getSalesAnalytics: "Reading sales data…",
  searchProducts: "Searching the catalog…",
  getAllCategories: "Listing categories…",
};

type Output = Record<string, unknown> & {
  error?: string;
  count?: number;
  range?: { from?: string; to?: string };
  summary?: { from?: string; to?: string };
  pagination?: { page?: number; totalPages?: number; total?: number };
  products?: unknown[];
  categories?: unknown[];
};

function describeResult(toolName: string, output: Output) {
  const count = output.count ?? 0;
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
  switch (toolName) {
    case "getSupportTickets":
      return [plural(count, "support ticket"), formatRange(output.range)];
    case "getReturnsHistory":
      return [plural(count, "return"), formatRange(output.range)];
    case "getSalesAnalytics":
      return [`Sales for ${plural(count, "product")}`, formatRange(output.summary)];
    case "getInventoryStock": {
      const p = output.pagination;
      return [
        `Stock for ${plural(count, "product")}`,
        p && (p.totalPages ?? 1) > 1 ? `page ${p.page} of ${p.totalPages}` : null,
      ];
    }
    case "searchProducts":
      return [`Catalog search · ${plural(output.products?.length ?? 0, "product")}`];
    case "getAllCategories": {
      const n = output.categories?.length ?? 0;
      return [`${n} ${n === 1 ? "category" : "categories"}`];
    }
    default:
      return [toolName];
  }
}

/** One-line summary of a back-office or catalog lookup. */
export function AdminToolActivity({
  toolName,
  part,
}: {
  toolName: string;
  part: ToolUIPart;
}) {
  if (part.state === "input-streaming" || part.state === "input-available") {
    return (
      <div role="status" className="flex items-center gap-2 px-1 text-xs">
        <Database className="size-3.5 text-muted-foreground" aria-hidden="true" />
        <Shimmer as="span" className="text-xs">
          {RUNNING_LABELS[toolName] ?? "Working…"}
        </Shimmer>
      </div>
    );
  }

  const output =
    part.state === "output-available" ? (part.output as Output) : undefined;
  const errorText =
    part.state === "output-error" ? part.errorText : output?.error;

  if (errorText) {
    return (
      <div role="alert" className="flex items-start gap-2 px-1 text-xs text-destructive">
        <AlertCircle className="mt-px size-3.5 shrink-0" aria-hidden="true" />
        <span>{errorText}</span>
      </div>
    );
  }
  if (!output) return null;

  const details = describeResult(toolName, output).filter(Boolean).join(" · ");
  return (
    <div className="flex items-center gap-2 px-1 text-xs text-muted-foreground">
      <Database className="size-3.5 shrink-0" aria-hidden="true" />
      <span>{details}</span>
    </div>
  );
}

export function AdminMemoryNote({
  invocation,
}: {
  invocation: SaveMemoryToolInvocation;
}) {
  if (
    invocation.state === "input-streaming" ||
    invocation.state === "input-available"
  ) {
    return (
      <div role="status" className="px-1 text-xs">
        <Shimmer as="span" className="text-xs">
          Saving to memory…
        </Shimmer>
      </div>
    );
  }
  const failed =
    invocation.state === "output-error" ||
    (invocation.state === "output-available" && !invocation.output.saved);
  if (failed) {
    const message =
      invocation.state === "output-error"
        ? invocation.errorText
        : invocation.state === "output-available" && "error" in invocation.output
          ? invocation.output.error
          : undefined;
    return (
      <div role="alert" className="flex items-start gap-2 px-1 text-xs text-destructive">
        <AlertCircle className="mt-px size-3.5 shrink-0" aria-hidden="true" />
        <span>Couldn't save to memory{message ? `: ${message}` : "."}</span>
      </div>
    );
  }
  if (invocation.state !== "output-available" || !invocation.output.saved) {
    return null;
  }
  return (
    <div className="flex items-start gap-2 rounded-md border border-border bg-secondary/50 px-3 py-2 text-xs">
      <BookmarkCheck className="mt-px size-3.5 shrink-0 text-foreground" aria-hidden="true" />
      <span>
        <span className="font-medium">Saved to memory:</span>{" "}
        <span className="text-muted-foreground">{invocation.output.note}</span>
      </span>
    </div>
  );
}

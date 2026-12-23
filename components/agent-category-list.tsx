"use client";

import { ToolError, ToolPending } from "@/components/agent-tool-status";
import type { GetAllCategoriesToolInvocation } from "@/lib/agent";

export function AgentCategoryList({
  invocation,
  onSelect,
  disabled,
}: {
  invocation: GetAllCategoriesToolInvocation;
  onSelect: (categoryName: string) => void;
  disabled?: boolean;
}) {
  if (
    invocation.state === "input-streaming" ||
    invocation.state === "input-available"
  ) {
    return <ToolPending label="Checking categories…" />;
  }
  if (invocation.state === "output-error") {
    return (
      <ToolError title="Couldn't load categories" message={invocation.errorText} />
    );
  }
  if (invocation.state !== "output-available") return null;
  const output = invocation.output;
  if ("error" in output) {
    return <ToolError title="Couldn't load categories" message={output.error} />;
  }

  return (
    <nav aria-label="Shop by category">
      <ul className="flex flex-wrap gap-1.5">
        {output.categories.map((category) => (
          <li key={category.slug}>
            <button
              type="button"
              disabled={disabled}
              onClick={() => onSelect(category.name)}
              className="rounded-full border border-border bg-card px-3 py-1 text-xs transition-colors hover:border-foreground/30 hover:bg-secondary disabled:pointer-events-none disabled:opacity-50"
            >
              {category.name}
              <span className="ml-1 text-muted-foreground">
                {category.productCount}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}

"use client";

import Image from "next/image";
import Link from "next/link";
import {
  ToolError,
  ToolNotice,
  ToolPending,
} from "@/components/agent-tool-status";
import type { SearchProductsToolInvocation } from "@/lib/agent";
import { formatPrice } from "@/lib/format";

export function AgentProductList({
  invocation,
}: {
  invocation: SearchProductsToolInvocation;
}) {
  if (
    invocation.state === "input-streaming" ||
    invocation.state === "input-available"
  ) {
    const query = invocation.input?.query?.trim();
    const category = invocation.input?.category;
    const label = query
      ? `Searching for “${query}”…`
      : category
        ? `Browsing ${category}…`
        : "Browsing the catalog…";
    return <ToolPending label={label} />;
  }

  if (invocation.state === "output-error") {
    return (
      <ToolError
        title="Product search didn't work"
        message={invocation.errorText}
      />
    );
  }

  if (invocation.state !== "output-available") return null;
  const output = invocation.output;

  if ("error" in output) {
    return <ToolError title="Product search didn't work" message={output.error} />;
  }

  if (output.products.length === 0) {
    return (
      <ToolNotice>
        No products matched
        {output.query ? ` “${output.query}”` : ""}
        {output.category ? ` in ${output.category}` : ""}.
      </ToolNotice>
    );
  }

  const { page, total, totalPages } = output.pagination;

  return (
    <section
      aria-label={
        output.query ? `Search results for ${output.query}` : "Products"
      }
      className="space-y-2"
    >
      <ul className="grid grid-cols-2 gap-2">
        {output.products.map((product) => (
          <li key={product.id}>
            <Link
              href={product.url}
              className="group block h-full overflow-hidden rounded-lg border border-border bg-card transition-colors hover:border-foreground/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <div className="relative aspect-square overflow-hidden bg-secondary">
                {product.image && (
                  <Image
                    src={product.image}
                    alt=""
                    fill
                    sizes="(min-width: 768px) 200px, 45vw"
                    className="object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                )}
              </div>
              <div className="space-y-0.5 p-2.5">
                <h3 className="line-clamp-2 text-sm font-medium leading-snug text-foreground">
                  {product.name}
                </h3>
                <p className="text-sm text-muted-foreground">
                  {formatPrice(product.price, product.currency)}
                </p>
              </div>
            </Link>
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted-foreground">
        Showing {output.products.length} of {total} product
        {total === 1 ? "" : "s"}
        {totalPages > 1 ? ` · page ${page} of ${totalPages}` : ""}
      </p>
    </section>
  );
}

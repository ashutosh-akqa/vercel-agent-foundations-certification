"use client";

import Image from "next/image";
import { CheckCircle2 } from "lucide-react";
import {
  ToolError,
  ToolNotice,
  ToolPending,
} from "@/components/agent-tool-status";
import type { ReturnOrderToolInvocation } from "@/lib/agent";
import { formatPrice } from "@/lib/format";

export function AgentReturnStatus({
  invocation,
}: {
  invocation: ReturnOrderToolInvocation;
}) {
  if (
    invocation.state === "input-streaming" ||
    invocation.state === "input-available"
  ) {
    const orderId = invocation.input?.orderId;
    return (
      <ToolPending
        label={orderId ? `Filing a return for order ${orderId}…` : "Filing your return…"}
      />
    );
  }

  if (invocation.state === "output-error") {
    return (
      <ToolError
        title="We couldn't file that return"
        message={invocation.errorText}
      />
    );
  }

  if (invocation.state !== "output-available") return null;
  const output = invocation.output;

  if (output.status === "already_filed") {
    return (
      <ToolNotice>
        <p className="font-medium text-foreground">
          A return is already open for order {output.orderId}
        </p>
        {output.referenceId && (
          <p className="mt-1 break-all text-xs">Reference: {output.referenceId}</p>
        )}
      </ToolNotice>
    );
  }

  if (output.status !== "filed") {
    return (
      <ToolError
        title={
          output.status === "not_found"
            ? "Order not found"
            : output.status === "not_eligible"
              ? "This order can't be returned"
              : "We couldn't file that return"
        }
        message={output.error}
      />
    );
  }

  return (
    <article
      aria-label={`Return filed for order ${output.orderId}`}
      className="space-y-3 rounded-lg border border-border bg-card p-4"
    >
      <div className="flex items-start gap-2">
        <CheckCircle2
          className="mt-0.5 size-4 shrink-0 text-green-600"
          aria-hidden="true"
        />
        <div className="min-w-0">
          <h3 className="text-sm font-semibold">
            Return filed for order {output.orderId}
          </h3>
          <p className="text-xs text-muted-foreground">
            We'll email you as it's processed. Your refund is finalized once
            the return is reviewed.
          </p>
        </div>
      </div>
      <ul className="divide-y divide-border rounded-md border border-border">
        {output.items.map((item) => (
          <li key={item.productId} className="flex items-center gap-3 p-2">
            <div className="relative size-10 shrink-0 overflow-hidden rounded bg-secondary">
              {item.image && (
                <Image src={item.image} alt="" fill sizes="40px" className="object-cover" />
              )}
            </div>
            <div className="min-w-0 flex-1 text-sm">
              <p className="truncate font-medium">{item.name}</p>
              <p className="text-xs text-muted-foreground">
                Qty {item.quantity} · {formatPrice(item.lineTotal, output.currency)}
              </p>
            </div>
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted-foreground">Reason: {output.reason}</p>
    </article>
  );
}

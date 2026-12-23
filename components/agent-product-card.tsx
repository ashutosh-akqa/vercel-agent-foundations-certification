"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { ShoppingBag } from "lucide-react";
import { ToolError, ToolPending } from "@/components/agent-tool-status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useCart } from "@/components/cart-provider";
import type { ProductDetailsToolInvocation } from "@/lib/agent";
import { formatPrice } from "@/lib/format";
import { cn } from "@/lib/utils";

type ProductDetails = Extract<
  Extract<ProductDetailsToolInvocation, { state: "output-available" }>["output"],
  { product: unknown }
>;

function StockBadge({ stock }: { stock: ProductDetails["stock"] }) {
  if (!stock) {
    return <Badge variant="outline">Availability unknown</Badge>;
  }
  if (!stock.inStock) {
    return <Badge variant="destructive">Out of stock</Badge>;
  }
  if (stock.lowStock) {
    return (
      <Badge variant="secondary" className="text-amber-700 dark:text-amber-400">
        Only {stock.available} left
      </Badge>
    );
  }
  return <Badge variant="secondary">In stock</Badge>;
}

function ProductDetailsCard({ details }: { details: ProductDetails }) {
  const { product, stock, url } = details;
  const [activeImage, setActiveImage] = useState(0);
  const { addToCart, isPending } = useCart();
  const image = product.images[activeImage] ?? product.images[0];
  const canBuy = stock?.inStock ?? false;

  return (
    <article
      aria-label={product.name}
      className="overflow-hidden rounded-lg border border-border bg-card"
    >
      {image && (
        <div className="relative aspect-4/3 bg-secondary">
          <Image
            src={image}
            alt={product.name}
            fill
            sizes="(min-width: 768px) 420px, 90vw"
            className="object-cover"
          />
        </div>
      )}
      {product.images.length > 1 && (
        <div className="flex gap-2 px-4 pt-3" role="group" aria-label="Product images">
          {product.images.map((src, i) => (
            <button
              key={src}
              type="button"
              onClick={() => setActiveImage(i)}
              aria-label={`Show image ${i + 1} of ${product.images.length}`}
              aria-pressed={i === activeImage}
              className={cn(
                "relative size-12 overflow-hidden rounded-md border bg-secondary",
                i === activeImage
                  ? "border-foreground"
                  : "border-border opacity-70 hover:opacity-100",
              )}
            >
              <Image src={src} alt="" fill sizes="48px" className="object-cover" />
            </button>
          ))}
        </div>
      )}
      <div className="space-y-3 p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-base font-semibold leading-tight">
              {product.name}
            </h3>
            <p className="mt-0.5 text-sm text-muted-foreground">
              {formatPrice(product.price, product.currency)}
            </p>
          </div>
          <StockBadge stock={stock} />
        </div>
        <p className="text-sm leading-relaxed text-muted-foreground">
          {product.description}
        </p>
        {product.tags.length > 0 && (
          <ul className="flex flex-wrap gap-1" aria-label="Tags">
            {product.tags.map((tag) => (
              <li
                key={tag}
                className="rounded-full bg-secondary px-2 py-0.5 text-xs text-muted-foreground"
              >
                {tag}
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <Button
            size="sm"
            onClick={() => addToCart(product, 1)}
            disabled={!canBuy || isPending}
          >
            <ShoppingBag className="size-4" aria-hidden="true" />
            {canBuy ? "Add to cart" : "Unavailable"}
          </Button>
          <Button asChild size="sm" variant="outline">
            <Link href={url}>View product</Link>
          </Button>
        </div>
      </div>
    </article>
  );
}

export function AgentProductCard({
  invocation,
}: {
  invocation: ProductDetailsToolInvocation;
}) {
  if (
    invocation.state === "input-streaming" ||
    invocation.state === "input-available"
  ) {
    return <ToolPending label="Looking up product details…" />;
  }

  if (invocation.state === "output-error") {
    return (
      <ToolError
        title="Couldn't load that product"
        message={invocation.errorText}
      />
    );
  }

  if (invocation.state !== "output-available") return null;
  const output = invocation.output;

  if ("error" in output) {
    return (
      <ToolError
        title={
          output.code === "NOT_FOUND"
            ? "We couldn't find that product"
            : "Couldn't load that product"
        }
        message={output.code === "NOT_FOUND" ? undefined : output.error}
      />
    );
  }

  return <ProductDetailsCard details={output} />;
}

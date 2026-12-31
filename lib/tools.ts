import { tool } from "ai";
import { start } from "workflow/api";
import { HookConflictError } from "workflow/errors";
import { z } from "zod";
import {
  getCategories,
  getOrder,
  getProductById,
  getProductStock,
  getProductsPage,
} from "@/lib/api";
import { toToolFailure } from "@/lib/tool-errors";
import type { Product } from "@/lib/types";
import { returnFlow } from "@/lib/workflows/return-flow";

// Every `execute` opens with "use step": the agent loop runs inside a durable
// workflow, so each tool call is retried on transient failure and replayed
// from the event log (never re-executed) when a run resumes.

const DEFAULT_PAGE_SIZE = 12;
const SUMMARY_DESCRIPTION_LENGTH = 180;

function productUrl(product: Pick<Product, "slug">) {
  return `/products/${product.slug}`;
}

function truncate(text: string, max: number) {
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

export const searchProducts = tool({
  description: `Search the Ship It Shop catalog. Use it whenever the shopper asks what the store sells, wants recommendations, or describes something they're looking for. Call it with no arguments to browse the full catalog. Narrow with a free-text query and/or a category slug from getAllCategories. Results are paginated; use page to fetch more when hasNextPage is true. The chat already renders the returned products as cards, so don't repeat the whole list in your reply.`,
  inputSchema: z.object({
    query: z
      .string()
      .max(100)
      .optional()
      .describe(
        "Free-text search terms, e.g. 'hoodie' or 'water bottle'. Omit to browse everything.",
      ),
    category: z
      .string()
      .max(50)
      .optional()
      .describe(
        "Category slug exactly as returned by getAllCategories (e.g. 'hoodies'). Only set it when the shopper clearly wants one category.",
      ),
    page: z
      .number()
      .int()
      .min(1)
      .max(100)
      .optional()
      .describe("1-based page number. Defaults to 1."),
    limit: z
      .number()
      .int()
      .min(1)
      .max(50)
      .optional()
      .describe(`Products per page, 1–50. Defaults to ${DEFAULT_PAGE_SIZE}.`),
  }),
  execute: async ({ query, category, page, limit }) => {
    "use step";
    const search = query?.trim() || undefined;
    const categorySlug = category?.trim().toLowerCase() || undefined;
    try {
      const { data, meta } = await getProductsPage({
        search,
        category: categorySlug,
        page: page ?? 1,
        limit: limit ?? DEFAULT_PAGE_SIZE,
      });
      return {
        query: search ?? null,
        category: categorySlug ?? null,
        products: data.map((p) => ({
          id: p.id,
          slug: p.slug,
          name: p.name,
          price: p.price,
          currency: p.currency,
          category: p.category,
          image: p.images[0] ?? null,
          description: truncate(p.description, SUMMARY_DESCRIPTION_LENGTH),
          url: productUrl(p),
        })),
        pagination: {
          page: meta.pagination.page,
          total: meta.pagination.total,
          totalPages: meta.pagination.totalPages,
          hasNextPage: meta.pagination.hasNextPage,
        },
      };
    } catch (err) {
      return toToolFailure(err, "Product search");
    }
  },
});

export const getAllCategories = tool({
  description: `List the store's current product categories with their slugs and product counts. Use it to discover valid category filters for searchProducts, or when the shopper asks what kinds of products the store carries. Never guess category slugs.`,
  inputSchema: z.object({}),
  execute: async () => {
    "use step";
    try {
      const categories = await getCategories();
      return {
        categories: categories.map((c) => ({
          slug: c.slug,
          name: c.name,
          productCount: c.productCount,
        })),
      };
    } catch (err) {
      return toToolFailure(err, "Category list");
    }
  },
});

export const getProductDetails = tool({
  description: `Get the full details for one product: description, price, every image, tags, and live stock. Use it whenever the shopper asks about a specific item (details, materials, colour, availability), and prefer it over searchProducts once you know which product they mean. The chat renders the result as a product card.`,
  inputSchema: z.object({
    productId: z
      .string()
      .min(1)
      .max(100)
      .describe(
        "The product id or slug, exactly as returned by searchProducts.",
      ),
  }),
  execute: async ({ productId }) => {
    "use step";
    const id = productId.trim();
    try {
      const [product, stock] = await Promise.all([
        getProductById(id),
        // Stock is a separate live endpoint; the card is still useful without it.
        getProductStock(id).catch((err) => {
          console.error(`[getProductDetails] stock lookup failed for ${id}`, err);
          return null;
        }),
      ]);
      return {
        product,
        url: productUrl(product),
        stock: stock
          ? {
              available: stock.stock,
              inStock: stock.inStock,
              lowStock: stock.lowStock,
            }
          : null,
      };
    } catch (err) {
      return toToolFailure(err, "Product lookup");
    }
  },
});

export const returnOrder = tool({
  description: `File a return for a shopper's past order. Requires the order ID and the reason for the return. Optionally return only some items by passing their product ids; otherwise every item on the order is returned. The order is checked first: only fulfilled orders can be returned, and only one return can be filed per order (status "already_filed" gives the existing reference). When it succeeds, the return is filed and processed in the background (customer notification, refund pre-authorization, filing), so tell the shopper it has been filed and that the refund is confirmed after the return is reviewed.`,
  inputSchema: z.object({
    orderId: z
      .string()
      .regex(/^\d{5}$/, "Order IDs are 5 digits, e.g. 11111.")
      .describe("The 5-digit order ID, e.g. '11111'."),
    reason: z
      .string()
      .min(3)
      .max(500)
      .describe("The shopper's reason for the return, in their own words."),
    productIds: z
      .array(z.string().min(1).max(100))
      .max(20)
      .optional()
      .describe(
        "Product ids of the items to return. Omit to return the whole order.",
      ),
  }),
  execute: async ({ orderId, reason, productIds }) => {
    "use step";
    let order;
    try {
      order = await getOrder(orderId);
    } catch (err) {
      const failure = toToolFailure(err, "Order lookup");
      return {
        status: failure.code === "NOT_FOUND" ? "not_found" : "error",
        orderId,
        error:
          failure.code === "NOT_FOUND"
            ? `We couldn't find an order with ID ${orderId}.`
            : failure.error,
      } as const;
    }

    if (order.status !== "fulfilled") {
      return {
        status: "not_eligible",
        orderId,
        orderStatus: order.status,
        error:
          order.status === "cancelled"
            ? `Order ${orderId} was cancelled, so there is nothing to return.`
            : `Order ${orderId} hasn't been fulfilled yet, so it can't be returned.`,
      } as const;
    }

    const selected = productIds?.length
      ? order.items.filter((item) => productIds.includes(item.productId))
      : order.items;
    if (selected.length === 0) {
      return {
        status: "invalid_items",
        orderId,
        error: `None of those items are on order ${orderId}.`,
        orderItems: order.items.map((item) => ({
          productId: item.productId,
          name: item.product?.name ?? item.productId,
        })),
      } as const;
    }

    const items = selected.map((item) => ({
      productId: item.productId,
      quantity: item.quantity,
    }));
    // One return per order. The token makes `start` idempotent, so a repeat
    // request (or a retry of this step) gets the existing return instead of a
    // duplicate. The store API itself accepts duplicate returns.
    let run;
    try {
      run = await start(returnFlow, [{ orderId: order.id, reason, items }], {
        hook: { token: `return-order:${order.id}`, minRetention: "30d" },
      });
    } catch (err) {
      if (!HookConflictError.is(err)) throw err;
      return {
        status: "already_filed",
        orderId,
        referenceId: err.conflictingRunId ?? null,
        error: `A return has already been filed for order ${orderId}, and only one return can be filed per order.`,
      } as const;
    }

    return {
      status: "filed",
      orderId: order.id,
      reason,
      referenceId: run.runId,
      currency: order.currency,
      items: selected.map((item) => ({
        productId: item.productId,
        name: item.product?.name ?? item.productId,
        image: item.product?.images[0] ?? null,
        quantity: item.quantity,
        lineTotal: item.lineTotal,
      })),
    } as const;
  },
});

export const shoppingTools = {
  searchProducts,
  getAllCategories,
  getProductDetails,
  returnOrder,
};

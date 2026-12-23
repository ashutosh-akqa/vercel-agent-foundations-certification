import { tool } from "ai";
import { z } from "zod";
import {
  getBackOfficeReturns,
  getBackOfficeSales,
  getBackOfficeStock,
  getBackOfficeSupportTickets,
} from "@/lib/api";
import { appendMemory, containsSecret } from "@/lib/admin-memory";
import { DATA_DIR, getAdminSandbox, SANDBOX_ROOT } from "@/lib/sandbox";
import { toToolFailure } from "@/lib/tool-errors";
import { getAllCategories, searchProducts } from "@/lib/tools";

// Admin-only capabilities. These are registered on the admin workflow only;
// the shopping agent never sees them. Store access is read-only.

/** Rows returned inline to the model; larger results are analysed in the sandbox. */
const INLINE_ROW_LIMIT = 40;
const MAX_OUTPUT_CHARS = 8_000;
const COMMAND_TIMEOUT_MS = 2 * 60 * 1000;

const dateInput = z
  .string()
  .regex(
    /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})?)?$/,
    "Use YYYY-MM-DD or an ISO 8601 datetime.",
  );

const dateRange = {
  from: dateInput
    .optional()
    .describe(
      "Inclusive start (YYYY-MM-DD or ISO 8601). Defaults to 30 days before `to`.",
    ),
  to: dateInput
    .optional()
    .describe("Inclusive end (YYYY-MM-DD or ISO 8601). Defaults to now."),
};

function invalidRange(from?: string, to?: string) {
  if (from && to && Date.parse(from) > Date.parse(to)) {
    return {
      code: "INVALID_REQUEST" as const,
      error: `The start date (${from}) is after the end date (${to}).`,
    };
  }
  return null;
}

function hashFilters(filters: Record<string, unknown>) {
  const text = JSON.stringify(filters);
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

/**
 * Saves a fetched dataset into the sandbox so `bash` can compute over exactly
 * what the tool returned. Returns the file path, or null if the sandbox is
 * unavailable (the data is still returned to the model).
 */
async function saveDataset(
  name: string,
  filters: Record<string, unknown>,
  payload: unknown,
): Promise<string | null> {
  const path = `${DATA_DIR}/${name}_${hashFilters(filters)}.json`;
  try {
    const sandbox = await getAdminSandbox();
    await sandbox.writeFiles([
      {
        path,
        content: JSON.stringify(
          { fetchedAt: new Date().toISOString(), filters, ...(payload as object) },
          null,
          1,
        ),
      },
    ]);
    return path;
  } catch (err) {
    console.error(`[admin-tools] could not save ${name} to sandbox`, err);
    return null;
  }
}

function inlineRows<T>(rows: T[], dataFile: string | null) {
  if (rows.length <= INLINE_ROW_LIMIT || !dataFile) {
    return { rows, truncated: false };
  }
  return { rows: rows.slice(0, INLINE_ROW_LIMIT), truncated: true };
}

export const getSupportTickets = tool({
  description: `Read support tickets created in a date range, with optional status, priority, category, and assignee filters. Each ticket has subject, status, priority, category, assignee (null when unassigned), related order/return ids, a message preview, and timestamps. History covers roughly the last 180 days. The full result is saved to dataFile in the sandbox for analysis with bash.`,
  inputSchema: z.object({
    ...dateRange,
    status: z.enum(["open", "pending", "resolved", "closed"]).optional(),
    priority: z.enum(["low", "normal", "high", "urgent"]).optional(),
    category: z
      .enum([
        "shipping",
        "returns",
        "product_quality",
        "sizing",
        "billing",
        "payment",
        "account",
        "other",
      ])
      .optional(),
    assignee: z
      .string()
      .min(1)
      .max(50)
      .optional()
      .describe('Staff username, e.g. "alex". Excludes unassigned tickets.'),
    limit: z
      .number()
      .int()
      .min(1)
      .max(500)
      .optional()
      .describe("Maximum tickets to return (1–500, default 25)."),
  }),
  execute: async (input) => {
    "use step";
    const bad = invalidRange(input.from, input.to);
    if (bad) return bad;
    try {
      const { data, meta } = await getBackOfficeSupportTickets(input);
      const dataFile = await saveDataset("support_tickets", input, {
        range: meta,
        tickets: data,
      });
      const { rows, truncated } = inlineRows(data, dataFile);
      return {
        count: data.length,
        range: { from: meta.from, to: meta.to },
        tickets: rows,
        truncated,
        dataFile,
      };
    } catch (err) {
      return toToolFailure(err, "Support tickets");
    }
  },
});

export const getReturnsHistory = tool({
  description: `Read historical returns created in a date range, with optional lifecycle status, decision, and limit filters. Each return includes the returned items (productId, quantity), reason, status, decision (approved/rejected/needs_info, only once completed), refundAmount in cents, notes, and the related order summary (id, total, status) when available. History covers roughly the last 180 days. The full result is saved to dataFile in the sandbox for analysis with bash.`,
  inputSchema: z.object({
    ...dateRange,
    status: z.enum(["pending", "processing", "completed"]).optional(),
    decision: z
      .enum(["approved", "rejected", "needs_info"])
      .optional()
      .describe("Implies status=completed."),
    limit: z
      .number()
      .int()
      .min(1)
      .max(500)
      .optional()
      .describe("Maximum returns to include (1–500, default 25). Use 500 for analysis."),
  }),
  execute: async (input) => {
    "use step";
    const bad = invalidRange(input.from, input.to);
    if (bad) return bad;
    try {
      const { data, meta } = await getBackOfficeReturns(input);
      const dataFile = await saveDataset("returns", input, {
        range: meta,
        returns: data,
      });
      const { rows, truncated } = inlineRows(data, dataFile);
      return {
        count: data.length,
        range: { from: meta.from, to: meta.to },
        returns: rows,
        truncated,
        dataFile,
      };
    } catch (err) {
      return toToolFailure(err, "Returns history");
    }
  },
});

export const getInventoryStock = tool({
  description: `Read current stock levels, sorted by stock ascending (out-of-stock first). Filter to specific product ids, to low-stock items (1–5 units), or by availability. Results are paginated: check pagination.hasNextPage and request the next page when you need every row. The result is saved to dataFile in the sandbox for analysis with bash.`,
  inputSchema: z.object({
    productIds: z
      .array(z.string().min(1).max(100))
      .max(100)
      .optional()
      .describe("Only these product ids (from searchProducts or sales data)."),
    lowStock: z
      .boolean()
      .optional()
      .describe("true = only 1–5 units in stock; false = exclude low-stock items."),
    inStock: z
      .boolean()
      .optional()
      .describe("true = at least one unit; false = only out-of-stock items."),
    page: z.number().int().min(1).optional().describe("1-based page, default 1."),
    limit: z
      .number()
      .int()
      .min(1)
      .max(200)
      .optional()
      .describe("Rows per page (1–200, default 50)."),
  }),
  execute: async (input) => {
    "use step";
    try {
      const { data, meta } = await getBackOfficeStock(input);
      const dataFile = await saveDataset("inventory", input, {
        pagination: meta.pagination,
        stock: data,
      });
      const { rows, truncated } = inlineRows(data, dataFile);
      return {
        count: data.length,
        stock: rows,
        truncated,
        pagination: meta.pagination,
        dataFile,
      };
    } catch (err) {
      return toToolFailure(err, "Inventory");
    }
  },
});

export const getSalesAnalytics = tool({
  description: `Read sales totals per product for a date range (default: last 30 days), optionally for a single product id. Each row has unitsSold, ordersCount, and revenue in cents; rows are sorted by unitsSold descending. The summary has the exact window, number of days, currency, and overall totals. Sales history covers roughly the last 180 days. The full result is saved to dataFile in the sandbox for analysis with bash.`,
  inputSchema: z.object({
    ...dateRange,
    productId: z
      .string()
      .min(1)
      .max(100)
      .optional()
      .describe("Restrict to one product id. Unknown ids return NOT_FOUND."),
  }),
  execute: async (input) => {
    "use step";
    const bad = invalidRange(input.from, input.to);
    if (bad) return bad;
    try {
      const { data, meta } = await getBackOfficeSales(input);
      const dataFile = await saveDataset("sales", input, {
        summary: meta,
        sales: data,
      });
      const { rows, truncated } = inlineRows(data, dataFile);
      return {
        count: data.length,
        summary: meta,
        sales: rows,
        truncated,
        dataFile,
      };
    } catch (err) {
      return toToolFailure(err, "Sales analytics");
    }
  },
});

function clip(text: string) {
  if (text.length <= MAX_OUTPUT_CHARS) return { text, clipped: false };
  return {
    text: `…[${text.length - MAX_OUTPUT_CHARS} earlier characters omitted]\n${text.slice(-MAX_OUTPUT_CHARS)}`,
    clipped: true,
  };
}

export const bash = tool({
  description: `Run a bash command in the admin's persistent, isolated Vercel Sandbox (working directory ${SANDBOX_ROOT}, no network access). Use python3 (standard library only) to compute aggregates, joins, rankings, and rates over the JSON files saved by the data tools (their dataFile paths). Files persist between conversations. Output is clipped to the last ${MAX_OUTPUT_CHARS} characters, so print concise results.`,
  inputSchema: z.object({
    command: z
      .string()
      .min(1)
      .max(20_000)
      .describe("The bash command to run, e.g. `python3 - <<'EOF' ... EOF`."),
  }),
  execute: async ({ command }) => {
    "use step";
    const sandbox = await getAdminSandbox();
    const result = await sandbox.runCommand({
      cmd: "bash",
      args: ["-lc", command],
      cwd: SANDBOX_ROOT,
      timeoutMs: COMMAND_TIMEOUT_MS,
    });
    const [stdout, stderr] = await Promise.all([
      result.stdout(),
      result.stderr(),
    ]);
    const out = clip(stdout);
    const err = clip(stderr);
    return {
      exitCode: result.exitCode,
      stdout: out.text,
      stderr: err.text,
      clipped: out.clipped || err.clipped,
    };
  },
});

export const saveMemory = tool({
  description: `Save one durable note to the admin memory file (memories.md in the sandbox) so it applies to future conversations. Save employee preferences (e.g. how to present numbers), corrections to your earlier answers, and business context that isn't in the data (e.g. seasonality, known one-off events). Don't save store data, one-off questions, customer personal data, or credentials.`,
  inputSchema: z.object({
    category: z.enum(["preference", "correction", "business_context"]),
    note: z
      .string()
      .min(3)
      .max(500)
      .describe("A short, self-contained sentence, e.g. 'Show return rates as percentages with one decimal.'"),
  }),
  execute: async ({ category, note }) => {
    "use step";
    if (containsSecret(note)) {
      return {
        saved: false,
        error: "That note looks like it contains a credential, so it wasn't saved.",
      };
    }
    await appendMemory(category, note, new Date().toISOString().slice(0, 10));
    return { saved: true, category, note };
  },
});

export const adminTools = {
  getSupportTickets,
  getReturnsHistory,
  getInventoryStock,
  getSalesAnalytics,
  searchProducts,
  getAllCategories,
  bash,
  saveMemory,
};

# Ship It Shop — Store Agents

Two AI agents built on the Ship It Shop starter (Vercel Agent Foundations Certification, "Store Agents" assignment):

- **Shopping agent**: the storefront chat, opened from the robot icon in the header. It searches the catalog, shows product cards with an add-to-cart button, lists categories, and files returns as a durable workflow.
- **Store admin agent**: `/admin` (demo password `letmeinadminagent`). It is a read-only operations assistant over support tickets, returns, inventory, and sales. It computes results with bash/python in a Vercel Sandbox and keeps a persistent memory file there.

Both agents run as **Vercel Workflows** through `@ai-sdk/workflow`, call models through **AI Gateway**, and render their chats with **AI Elements**.

## Setup

Prerequisites: Node.js 24+, [pnpm](https://pnpm.io) >= 11, the [Vercel CLI](https://vercel.com/docs/cli), and a Vercel account with AI Gateway and Sandbox access.

```bash
pnpm install
vercel link                  # link to your Vercel project
vercel env pull .env.local   # pulls VERCEL_OIDC_TOKEN (used by AI Gateway and Sandbox)
# then add BYPASS_SECRET (and optionally API_BASE_URL) to .env.local
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000). The OIDC token expires after about 12 hours; run `vercel env pull .env.local` again when model or sandbox calls start failing with auth errors.

To inspect workflow runs locally: `npx workflow inspect runs --web`.

## Environment variables

Values are not included here. `.env.local` is gitignored, and `.env.example` is the redacted template. Nothing secret uses the `NEXT_PUBLIC_` prefix.

| Variable | Required | Purpose |
| --- | --- | --- |
| `BYPASS_SECRET` | Yes | Swag Store API deployment-protection bypass value. Server-only. |
| `API_BASE_URL` | No | Swag Store API base URL. Defaults to `https://vercel-agentic-swag-store-api.vercel.app/api`. |
| `VERCEL_OIDC_TOKEN` | Yes, locally (or the key below) | Authenticates AI Gateway and Vercel Sandbox. `vercel env pull` writes it; on Vercel deployments it is provided automatically. |
| `AI_GATEWAY_API_KEY` | Optional | Alternative AI Gateway credential when not using OIDC. |
| `NEXT_PUBLIC_SITE_URL` | No | Public site URL for metadata. Defaults to `http://localhost:3000`. |

On Vercel, set `BYPASS_SECRET` (and `API_BASE_URL` if overridden) in the project's environment variables.

## Architecture

```
app/api/chat/route.ts                 POST: start chatFlow, stream UI chunks, return x-workflow-run-id
app/api/chat/[id]/stream/route.ts     GET: reconnect to a running chatFlow
app/api/admin/chat/route.ts           POST: start adminChatFlow (admin cookie required)
app/api/admin/chat/[id]/stream/...    GET: reconnect to a running adminChatFlow (admin cookie required)

lib/workflows/chat-flow.ts            "use workflow": WorkflowAgent + shopping tools
lib/workflows/return-flow.ts          "use workflow": verify order → notify → pre-authorize refund → file return
lib/workflows/admin-chat-flow.ts      "use workflow": load memory step → WorkflowAgent + admin tools
lib/tools.ts                          searchProducts, getAllCategories, getProductDetails, returnOrder
lib/admin-tools.ts                    back-office tools, bash, saveMemory
lib/agent.ts / lib/admin-agent.ts     models, instructions, UI message types
lib/sandbox.ts, lib/admin-memory.ts   named persistent sandbox and memories.md
lib/chat-request.ts                   request validation and stream resume, shared by both agents
hooks/use-workflow-chat.ts            useChat + WorkflowChatTransport with refresh recovery
components/agent-*.tsx                shopping generative UI
components/admin-*.tsx                admin chat, sandbox terminal, tool activity
```

### Durability and recovery

- Every tool `execute` is a workflow step (`"use step"`). Transient failures (network errors, 408/429/5xx) are thrown so the step retries. Permanent failures (not found, invalid input) are returned as structured data so the agent can explain them, and it never reports success that didn't happen.
- **Returns**: `returnOrder` validates the order up front (it must exist, be fulfilled, and contain the requested items). It then starts `returnFlow` and reports the return as filed with the workflow run id as the reference. Each side effect in `returnFlow` (customer notification, refund pre-authorization, filing) is its own step, so a retry only repeats the step that failed. Completed steps are replayed from the event log and never run again. A 4xx client error raises `FatalError` so the step doesn't retry pointlessly.
- **Chat recovery**: the client stores the active run id and the settled messages. After a refresh or disconnect, the hook restores the messages and reconnects to `/api/…/[id]/stream?startIndex=…`, so the reply continues where it left off without duplicated chunks. The stream routes check the run's workflow name, so a shopping run id can't be read through the admin route or the other way round.

### Shopping agent

- Tools: `searchProducts` (text, category, pagination), `getAllCategories`, `getProductDetails` (product plus live stock), and `returnOrder`.
- Generative UI: product grid, rich product card (gallery, stock badge, add to cart), category chips, and a return confirmation card. Each has pending and error states.
- It has no access to admin tools, the sandbox, or memory.

### Store admin agent

- Read-only tools: `getSupportTickets`, `getReturnsHistory`, `getInventoryStock`, `getSalesAnalytics`, `searchProducts`, and `getAllCategories`. The instructions forbid claiming to change inventory, resolve tickets, or issue refunds.
- **Exact numbers**: each back-office tool saves its full result as JSON in the sandbox and returns the `dataFile` path. Large results return only a preview inline. The agent runs python3 over those files with `bash` for joins, rates, and rankings, so it doesn't estimate or retype numbers.
- **Sandbox**: one named, persistent Vercel Sandbox per environment (`admin-agent-<env>`) with `networkPolicy: "deny-all"`. It holds no credentials. Commands time out after 2 minutes, and output is clipped. The chat shows each command with running, exit-code, and failure states.
- **Memory**: `/vercel/sandbox/memories.md`. Application code reads it in a workflow step at the start of each admin conversation and adds it to the system prompt. The agent adds notes with `saveMemory` (preferences, corrections, business context). It refuses notes that contain credentials and doesn't store data snapshots, because data is always re-fetched.
- **Access**: `proxy.ts` gates `/admin/*` and `/api/admin/*`, and the admin API routes check the cookie again.

## Scripts

| Command | Description |
| --- | --- |
| `pnpm dev` | Dev server on http://localhost:3000 |
| `pnpm build` | Production build (also compiles the workflows) |
| `pnpm start` | Serve the production build |

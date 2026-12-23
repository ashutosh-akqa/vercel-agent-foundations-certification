import { FatalError } from "workflow";
import {
  ApiRequestError,
  createReturn,
  getOrder,
  notifyReturnInProcess,
  preauthorizeRefund,
} from "@/lib/api";
import type { Order, RefundPreauthorization, Return } from "@/lib/types";

export interface ReturnFlowInput {
  orderId: string;
  reason: string;
  items: { productId: string; quantity: number }[];
}

/**
 * Durable return pipeline. Each side effect is its own step, so a failure
 * only retries the step that broke: if filing fails, the customer is not
 * notified twice and the refund is not pre-authorized twice, because the
 * completed steps replay from the workflow's event log instead of re-running.
 */
export async function returnFlow({ orderId, reason, items }: ReturnFlowInput) {
  "use workflow";

  const order = await getOrderStep(orderId);
  await notifyCustomerStep(order.id);
  const refund = await preauthorizeRefundStep(order.id);
  const filed = await fileReturnStep(order.id, reason, items);

  return {
    orderId: order.id,
    returnId: filed.id,
    returnStatus: filed.status,
    refundPreauthorizationId: refund.id,
    refundAmount: refund.amount,
    currency: refund.currency,
  };
}

// Client errors (unknown order, ineligible order, bad payload) will never
// succeed on retry, so fail the run instead of burning retries on them.
function failFastOnClientError(err: unknown): never {
  if (
    err instanceof ApiRequestError &&
    err.status >= 400 &&
    err.status < 500 &&
    err.status !== 408 &&
    err.status !== 429
  ) {
    throw new FatalError(err.message);
  }
  throw err;
}

async function getOrderStep(orderId: string): Promise<Order> {
  "use step";
  try {
    return await getOrder(orderId);
  } catch (err) {
    failFastOnClientError(err);
  }
}

async function notifyCustomerStep(orderId: string): Promise<void> {
  "use step";
  await notifyReturnInProcess(orderId);
}

async function preauthorizeRefundStep(
  orderId: string,
): Promise<RefundPreauthorization> {
  "use step";
  try {
    return await preauthorizeRefund(orderId);
  } catch (err) {
    failFastOnClientError(err);
  }
}

async function fileReturnStep(
  orderId: string,
  reason: string,
  items: ReturnFlowInput["items"],
): Promise<Return> {
  "use step";
  try {
    return await createReturn({ orderId, items, reason });
  } catch (err) {
    failFastOnClientError(err);
  }
}

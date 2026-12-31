"use server"

import { updateTag } from "next/cache"
import {
  ApiRequestError,
  cartAdd,
  cartGet,
  cartRemove,
  cartUpdate,
  getProductStock,
} from "./api"
import {
  clearCartToken,
  createCartToken,
  getCartToken,
  getOrCreateCartToken,
} from "./cart-token"
import type { CartWithProducts, StockInfo } from "./types"

const EMPTY_CART: CartWithProducts = {
  token: "",
  items: [],
  totalItems: 0,
  subtotal: 0,
  currency: "USD",
  createdAt: "",
  updatedAt: "",
}

// Carts expire on the API, so a saved cart_token can point to a cart that no longer exists.
function isMissingCart(err: unknown) {
  return err instanceof ApiRequestError && err.status === 404
}

export async function getCartAction(): Promise<CartWithProducts> {
  const token = await getCartToken()
  if (!token) return EMPTY_CART
  try {
    return await cartGet(token)
  } catch {
    return EMPTY_CART
  }
}

export async function addToCartAction(
  productId: string,
  quantity: number = 1,
): Promise<CartWithProducts> {
  const token = await getOrCreateCartToken()
  let cart: CartWithProducts
  try {
    cart = await cartAdd(token, productId, quantity)
  } catch (err) {
    if (!isMissingCart(err)) throw err
    cart = await cartAdd(await createCartToken(), productId, quantity)
  }
  updateTag("cart")
  return cart
}

export async function updateCartItemAction(
  productId: string,
  quantity: number,
): Promise<CartWithProducts> {
  const token = await getCartToken()
  if (!token) return EMPTY_CART
  try {
    const cart = await cartUpdate(token, productId, quantity)
    updateTag("cart")
    return cart
  } catch (err) {
    if (!isMissingCart(err)) throw err
    await clearCartToken()
    updateTag("cart")
    return EMPTY_CART
  }
}

export async function removeCartItemAction(
  productId: string,
): Promise<CartWithProducts> {
  const token = await getCartToken()
  if (!token) return EMPTY_CART
  try {
    const cart = await cartRemove(token, productId)
    updateTag("cart")
    return cart
  } catch (err) {
    if (!isMissingCart(err)) throw err
    await clearCartToken()
    updateTag("cart")
    return EMPTY_CART
  }
}

export async function getProductStockAction(
  idOrSlug: string,
): Promise<StockInfo> {
  return getProductStock(idOrSlug)
}

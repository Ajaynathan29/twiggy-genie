const messages = {
  CLARIFICATION_REQUIRED: "Ask which cart item to change and use its itemId from view_cart.",
  EMPTY_CART: "Add an item before previewing.",
  CONFIRMATION_REQUIRED: "Explicit confirmation is required for this preview.",
  INVALID_CONFIRMATION: "This confirmation is unavailable.",
  CONFIRMATION_EXPIRED: "The preview expired. Request a new preview.",
  CONFIRMATION_INVALIDATED: "Checkout details changed. Request a new preview.",
  PRICE_CHANGED: "Prices changed. Request a new preview.",
  DELIVERY_LOCATION_CHANGED: "Delivery details changed. Review the delivery city and request a new preview.",
  ADDITIONAL_CONFIRMATION_REQUIRED: "Approve the separate high-value challenge.",
  LIMIT_APPROVAL_REQUIRED: "Approve the exact proposed limits separately.",
  ORDER_NOT_FOUND: "Order not found.",
  CANCELLATION_NOT_ALLOWED: "Cancellation is no longer available.",
  UNAUTHENTICATED: "Sign in to continue.",
  PROFILE_REQUIRED: "Set up your delivery profile first.",
  INVALID_INPUT: "Check the request fields.",
  INVALID_QUANTITY: "Quantity must be an integer from 1 to 99.",
  DISH_NOT_FOUND: "Dish not found.",
  ITEM_NOT_FOUND: "Cart item not found.",
  RESTAURANT_NOT_FOUND: "Restaurant not found.",
  RESTAURANT_CLOSED: "This restaurant is closed.",
  DIET_CONFLICT: "This dish conflicts with dietary restrictions.",
  ALLERGEN_CONFLICT: "This dish conflicts with allergy restrictions.",
  ALLERGEN_UNKNOWN: "Allergen information is incomplete.",
  UNIT_PRICE_EXCEEDED: "An item exceeds the approved per-dish price ceiling.",
  BUDGET_EXCEEDED: "The total exceeds the spending limit.",
  ETA_EXCEEDED: "Delivery exceeds the time limit.",
  RESTAURANT_MISMATCH: "Clear the existing cart explicitly before switching restaurants.",
  DELIVERY_LOCATION_REQUIRED: "Valid delivery coordinates are required.",
  CART_VERSION_CONFLICT: "Refresh the cart and review the changes.",
  FORBIDDEN: "Request origin rejected.",
  INTERNAL_ERROR: "Unable to complete the request.",
};
export type Code = keyof typeof messages;
export class CommerceError extends Error {
  constructor(public code: Code, public status = 422) {
    super(messages[code]);
  }
}

# Workleisure: Promo Codes Workflow Documentation (Part 9)

The Promo Code system allows both Admins (Platform-wide) and Entity Managers (Venue-specific) to offer discounts and trial periods to users.

## 1. Promo Code Creation & Structure (`POST /api/promo-codes`)
Promo Codes are highly configurable.
* **Scope (`is_global`):** 
  * `true`: Created by Admins, applicable across all entities (e.g., "ISTART" launch promo).
  * `false`: Created by an EM, locked to their specific `entity_id`.
* **Discount Types (`discount_type`):**
  * `percentage`: Takes off a specific % up to maximum bounds.
  * `fixed_amount`: Direct flat discount.
  * `free_hours`: Specific to workspace bookings to grant 100% off for X hours.
* **Granular Targets:** Promos specify whether they apply to Bookings (`apply_to_bookings`), Food & Beverage orders (`apply_to_fnb_orders`), or both.

### Special Constraints (`special_promo_config`)
The system supports advanced business rules inside the `special_promo_config` object:
* `one_time_per_user`: Prevents a user from using the same code twice (tracked via the `used_by_users` array).
* `max_booking_hours`: Enforces that the booking cannot exceed X hours to qualify for the promo.
* `max_guests`: Enforces a limit on group sizes.

## 2. Validation & Caching (`POST /api/promo-codes/validate`)
Because Promo Codes are validated heavily during the pre-checkout phase as users type them in, the backend utilizes in-memory caching (`promoCache`).

1. **Cache Hit:** The backend immediately looks up `promo_global_{CODE}` or `promo_entity_{ID}_{CODE}`.
2. **Database Fallback:** If missed, it queries MongoDB, pulling the code and caching it indefinitely (until invalidated by an update/delete).
3. **Constraint Checking:**
   * Is it past `valid_until`?
   * Has it reached `max_uses`?
   * If `one_time_per_user`, does the `user_id` exist in the tracking array?
   * Are the booking parameters (guests/hours) within limits?
4. **Subscription Stacking (Anti-Abuse):** For special platform promos like "ISTART", the system queries the `ActiveSubscription` collection. If the user already has a running subscription, the promo is rejected ("No Stacking Allowed").

## 3. Application (`POST /api/promo-codes/apply`)
Once the booking or food order is confirmed (post-payment), the actual application endpoint is hit.
* It atomically increments `current_uses`.
* If `one_time_per_user` is true, it pushes the `user_id` and the `booking_id` into the tracking array to permanently lock out future reuse by that user.

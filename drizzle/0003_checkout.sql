CREATE TABLE "order_confirmations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"restaurant_id" text NOT NULL,
	"cart_id" uuid NOT NULL,
	"cart_version" integer NOT NULL,
	"channel" text NOT NULL,
	"snapshot" jsonb NOT NULL,
	"total_paise" integer NOT NULL,
	"state" text NOT NULL,
	"high_value" boolean NOT NULL,
	"challenge_id" uuid,
	"limits_approved_at" timestamp with time zone,
	"approved_at" timestamp with time zone,
	"additional_approved_at" timestamp with time zone,
	"expires_at" timestamp with time zone NOT NULL,
	"consumed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "confirmation_amount" CHECK ("order_confirmations"."total_paise" > 0 AND "order_confirmations"."high_value" = ("order_confirmations"."total_paise" > 200000)),
	CONSTRAINT "confirmation_state" CHECK ("order_confirmations"."state" in ('LIMIT_PENDING','PREVIEWED','AWAITING_ADDITIONAL_APPROVAL','READY_TO_PLACE','INVALIDATED','CONSUMED')),
	CONSTRAINT "confirmation_consent" CHECK ("order_confirmations"."state" <> 'CONSUMED' OR ("order_confirmations"."consumed_at" IS NOT NULL AND "order_confirmations"."approved_at" IS NOT NULL AND (NOT "order_confirmations"."high_value" OR "order_confirmations"."additional_approved_at" IS NOT NULL)))
);
--> statement-breakpoint
CREATE TABLE "order_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"previous" text,
	"status" text NOT NULL,
	"event_at" timestamp with time zone NOT NULL,
	"source" text NOT NULL,
	CONSTRAINT "event_transition" CHECK (case "order_events"."status"
    when 'PLACED' then "order_events"."previous" is null
    when 'ACCEPTED' then "order_events"."previous" is not distinct from 'PLACED'
    when 'PREPARING' then "order_events"."previous" is not distinct from 'ACCEPTED'
    when 'OUT_FOR_DELIVERY' then "order_events"."previous" is not distinct from 'PREPARING'
    when 'DELIVERED' then "order_events"."previous" is not distinct from 'OUT_FOR_DELIVERY'
    when 'CANCELLED' then coalesce("order_events"."previous" in ('PLACED','ACCEPTED'),false)
    else false end)
);
--> statement-breakpoint
CREATE TABLE "order_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"dish_id" text NOT NULL,
	"name" text NOT NULL,
	"quantity" integer NOT NULL,
	"unit_price_paise" integer NOT NULL,
	"line_subtotal_paise" integer NOT NULL,
	"veg_type" text NOT NULL,
	"jain_friendly" boolean NOT NULL,
	"allergens" text[] NOT NULL,
	CONSTRAINT "purchase_amount" CHECK ("order_items"."quantity" between 1 and 99 AND "order_items"."unit_price_paise" > 0 AND "order_items"."line_subtotal_paise" = "order_items"."quantity" * "order_items"."unit_price_paise")
);
--> statement-breakpoint
CREATE TABLE "orders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"restaurant_id" text NOT NULL,
	"restaurant_name" text NOT NULL,
	"confirmation_id" uuid NOT NULL,
	"status" text NOT NULL,
	"total_paise" integer NOT NULL,
	"location" jsonb NOT NULL,
	"estimated_delivery_minutes" integer NOT NULL,
	"step_seconds" integer NOT NULL,
	"cancelled_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "orders_confirmation_id_unique" UNIQUE("confirmation_id"),
	CONSTRAINT "order_positive" CHECK ("orders"."total_paise" > 0 AND "orders"."estimated_delivery_minutes" > 0 AND "orders"."step_seconds" > 0),
	CONSTRAINT "order_status" CHECK ("orders"."status" IN ('PLACED','ACCEPTED','PREPARING','OUT_FOR_DELIVERY','DELIVERED','CANCELLED')),
	CONSTRAINT "order_cancelled" CHECK (("orders"."status" = 'CANCELLED') = ("orders"."cancelled_at" IS NOT NULL))
);
--> statement-breakpoint
ALTER TABLE "order_confirmations" ADD CONSTRAINT "order_confirmations_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_confirmations" ADD CONSTRAINT "order_confirmations_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_confirmations" ADD CONSTRAINT "order_confirmations_cart_id_carts_id_fk" FOREIGN KEY ("cart_id") REFERENCES "public"."carts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_events" ADD CONSTRAINT "order_events_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_dish_id_dishes_id_fk" FOREIGN KEY ("dish_id") REFERENCES "public"."dishes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_confirmation_id_order_confirmations_id_fk" FOREIGN KEY ("confirmation_id") REFERENCES "public"."order_confirmations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "confirmation_cart_idx" ON "order_confirmations" USING btree ("cart_id","cart_version");--> statement-breakpoint
CREATE UNIQUE INDEX "order_event_once_idx" ON "order_events" USING btree ("order_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "purchase_line_idx" ON "order_items" USING btree ("order_id","dish_id");--> statement-breakpoint
CREATE INDEX "order_history_idx" ON "orders" USING btree ("user_id","created_at","id");
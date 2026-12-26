CREATE TABLE "dishes" (
	"id" text PRIMARY KEY NOT NULL,
	"restaurant_id" text NOT NULL,
	"name" text NOT NULL,
	"veg_type" text NOT NULL,
	"jain_friendly" boolean NOT NULL,
	"spice_level" integer NOT NULL,
	"allergens" text[] NOT NULL,
	"price" integer NOT NULL,
	"prep_minutes" integer NOT NULL,
	"rating" double precision NOT NULL,
	CONSTRAINT "valid_diet" CHECK ("dishes"."veg_type" in ('veg', 'egg', 'nonveg')),
	CONSTRAINT "valid_spice" CHECK ("dishes"."spice_level" between 0 and 5),
	CONSTRAINT "positive_price" CHECK ("dishes"."price" > 0),
	CONSTRAINT "positive_prep" CHECK ("dishes"."prep_minutes" > 0),
	CONSTRAINT "dish_rating" CHECK ("dishes"."rating" between 0 and 5)
);
--> statement-breakpoint
CREATE TABLE "restaurants" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"city" text NOT NULL,
	"cuisine" text NOT NULL,
	"description" text NOT NULL,
	"lat" double precision NOT NULL,
	"lng" double precision NOT NULL,
	"rating" double precision NOT NULL,
	"open_hours" text NOT NULL,
	"is_open" boolean NOT NULL,
	"price_band" integer NOT NULL,
	CONSTRAINT "valid_location" CHECK ("restaurants"."lat" between -90 and 90 and "restaurants"."lng" between -180 and 180),
	CONSTRAINT "restaurant_rating" CHECK ("restaurants"."rating" between 0 and 5),
	CONSTRAINT "valid_band" CHECK ("restaurants"."price_band" between 1 and 4)
);
--> statement-breakpoint
ALTER TABLE "dishes" ADD CONSTRAINT "dishes_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "dishes_menu_idx" ON "dishes" USING btree ("restaurant_id","veg_type","price");--> statement-breakpoint
CREATE INDEX "restaurants_city_open_cuisine_idx" ON "restaurants" USING btree ("city","is_open","cuisine");
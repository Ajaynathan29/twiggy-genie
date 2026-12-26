import { sql } from "drizzle-orm";
import { boolean, check, doublePrecision, index, integer, pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";

const time = (name: string) => timestamp(name, { withTimezone: true });
const timestamps = () => ({
  createdAt: time("created_at").defaultNow().notNull(),
  updatedAt: time("updated_at").defaultNow().notNull().$onUpdate(() => new Date()),
});
export const user = pgTable("user", {
  id: text().primaryKey(),
  name: text().notNull(),
  email: text().unique().notNull(),
  emailVerified: boolean("email_verified").default(false).notNull(),
  image: text(),
  isEvaluation: boolean("is_evaluation").default(false).notNull(),
  ...timestamps(),
});

const owner = () => text("user_id").notNull().references(() => user.id, { onDelete: "cascade" });

export const session = pgTable("session", {
  id: text().primaryKey(),
  token: text().unique().notNull(),
  expiresAt: time("expires_at").notNull(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  userId: owner(),
  ...timestamps(),
}, t => [index("session_owner_idx").on(t.userId)]);

export const account = pgTable("account", {
  id: text().primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: owner(),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: time("access_token_expires_at"),
  refreshTokenExpiresAt: time("refresh_token_expires_at"),
  scope: text(),
  password: text(),
  ...timestamps(),
}, t => [
  index("account_owner_idx").on(t.userId),
  uniqueIndex("account_provider_idx").on(t.providerId, t.accountId),
]);

export const verification = pgTable("verification", {
  id: text().primaryKey(),
  identifier: text().notNull(),
  value: text().notNull(),
  expiresAt: time("expires_at").notNull(),
  ...timestamps(),
}, t => [index("verification_identifier_idx").on(t.identifier)]);

export const cities = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"] as const;
export const profileDiets = ["veg", "jain", "eggetarian", "nonveg"] as const;

export const profiles = pgTable("profiles", {
  userId: owner().primaryKey(),
  city: text({ enum: cities }).notNull(),
  address: text(),
  latitude: doublePrecision().notNull(),
  longitude: doublePrecision().notNull(),
  diet: text({ enum: profileDiets }).notNull(),
  allergens: text().array().notNull(),
  default_budget_paise: integer().notNull(),
  ...timestamps(),
}, t => [
  check("profile_budget", sql`${t.default_budget_paise} >= 0`),
  check("profile_city", sql`${t.city} in ('Bengaluru','Mumbai','Delhi','Hyderabad','Chennai','Pune')`),
  check("profile_diet", sql`${t.diet} in ('veg','jain','eggetarian','nonveg')`),
  check("profile_location", sql`${t.latitude} between -90 and 90 and ${t.longitude} between -180 and 180`),
]);

export const accessTokens = pgTable("access_tokens", {
  id: text().primaryKey(),
  userId: owner(),
  tokenHash: text("token_hash").unique().notNull(),
  scope: text().notNull(),
  expiresAt: time("expires_at").notNull(),
  revokedAt: time("revoked_at"),
  createdAt: time("created_at").defaultNow().notNull(),
}, t => [index("token_owner_idx").on(t.userId)]);

export const issuanceLimit = pgTable("issuance_limit", {
  key: text().primaryKey(),
  window: time("window").notNull(),
  count: integer().notNull(),
});

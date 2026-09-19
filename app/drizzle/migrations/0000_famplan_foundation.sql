CREATE TABLE `user` (
  `id` text PRIMARY KEY NOT NULL,
  `name` text NOT NULL,
  `email` text NOT NULL,
  `email_verified` integer DEFAULT false NOT NULL,
  `image` text,
  `created_at` integer NOT NULL,
  `updated_at` integer NOT NULL,
  `username` text NOT NULL,
  `display_username` text,
  `disabled_at` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `user_email_unique` ON `user` (`email`);
--> statement-breakpoint
CREATE UNIQUE INDEX `user_username_unique` ON `user` (`username`);
--> statement-breakpoint
CREATE TABLE `session` (
  `id` text PRIMARY KEY NOT NULL,
  `expires_at` integer NOT NULL,
  `token` text NOT NULL,
  `created_at` integer NOT NULL,
  `updated_at` integer NOT NULL,
  `ip_address` text,
  `user_agent` text,
  `user_id` text NOT NULL REFERENCES `user`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE UNIQUE INDEX `session_token_unique` ON `session` (`token`);
--> statement-breakpoint
CREATE INDEX `session_user_id_idx` ON `session` (`user_id`);
--> statement-breakpoint
CREATE TABLE `account` (
  `id` text PRIMARY KEY NOT NULL,
  `account_id` text NOT NULL,
  `provider_id` text NOT NULL,
  `user_id` text NOT NULL REFERENCES `user`(`id`) ON DELETE CASCADE,
  `issuer` text DEFAULT 'local:credential' NOT NULL,
  `access_token` text,
  `refresh_token` text,
  `id_token` text,
  `access_token_expires_at` integer,
  `refresh_token_expires_at` integer,
  `scope` text,
  `password` text,
  `created_at` integer NOT NULL,
  `updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `account_issuer_account_unique` ON `account` (`issuer`,`account_id`);
--> statement-breakpoint
CREATE INDEX `account_user_id_idx` ON `account` (`user_id`);
--> statement-breakpoint
CREATE TABLE `verification` (
  `id` text PRIMARY KEY NOT NULL,
  `identifier` text NOT NULL,
  `value` text NOT NULL,
  `expires_at` integer NOT NULL,
  `created_at` integer NOT NULL,
  `updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `rate_limit` (
  `id` text PRIMARY KEY NOT NULL,
  `key` text NOT NULL,
  `count` integer NOT NULL,
  `last_request` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `rate_limit_key_unique` ON `rate_limit` (`key`);
--> statement-breakpoint
CREATE TABLE `households` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `name` text NOT NULL,
  `timezone` text NOT NULL,
  `created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `households_name_unique` ON `households` (`name`);
--> statement-breakpoint
CREATE TABLE `household_members` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `household_id` integer NOT NULL REFERENCES `households`(`id`) ON DELETE CASCADE,
  `user_id` text NOT NULL REFERENCES `user`(`id`) ON DELETE CASCADE,
  `role` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `household_members_household_user_unique` ON `household_members` (`household_id`,`user_id`);
--> statement-breakpoint
CREATE INDEX `household_members_household_idx` ON `household_members` (`household_id`);
--> statement-breakpoint
CREATE INDEX `household_members_user_idx` ON `household_members` (`user_id`);
--> statement-breakpoint
CREATE TABLE `api_keys` (
  `id` text PRIMARY KEY NOT NULL,
  `user_id` text NOT NULL REFERENCES `user`(`id`) ON DELETE CASCADE,
  `household_id` integer NOT NULL REFERENCES `households`(`id`) ON DELETE CASCADE,
  `name` text NOT NULL,
  `key_prefix` text NOT NULL,
  `key_hash` text NOT NULL,
  `expires_at` integer NOT NULL,
  `last_used_at` integer,
  `revoked_at` integer,
  `created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `api_keys_key_prefix_unique` ON `api_keys` (`key_prefix`);
--> statement-breakpoint
CREATE UNIQUE INDEX `api_keys_key_hash_unique` ON `api_keys` (`key_hash`);
--> statement-breakpoint
CREATE INDEX `api_keys_user_household_idx` ON `api_keys` (`user_id`,`household_id`);
--> statement-breakpoint
CREATE INDEX `api_keys_household_idx` ON `api_keys` (`household_id`);
--> statement-breakpoint
CREATE TABLE `units` (
  `code` text PRIMARY KEY NOT NULL,
  `name` text NOT NULL,
  `symbol` text NOT NULL,
  `dimension` text NOT NULL CHECK (`dimension` IN ('mass', 'volume', 'count')),
  `base_multiplier` real NOT NULL CHECK (`base_multiplier` > 0)
);
--> statement-breakpoint
CREATE TABLE `products` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `household_id` integer NOT NULL REFERENCES `households`(`id`) ON DELETE CASCADE,
  `name` text NOT NULL,
  `normalized_name` text NOT NULL,
  `default_unit_code` text REFERENCES `units`(`code`) ON DELETE SET NULL,
  `archived_at` integer,
  `created_at` integer NOT NULL,
  `updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `products_household_normalized_name_unique` ON `products` (`household_id`,`normalized_name`);
--> statement-breakpoint
CREATE INDEX `products_household_idx` ON `products` (`household_id`);
--> statement-breakpoint
CREATE TABLE `recipes` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `household_id` integer NOT NULL REFERENCES `households`(`id`) ON DELETE CASCADE,
  `name` text NOT NULL,
  `description` text,
  `servings` real NOT NULL CHECK (`servings` > 0),
  `created_by_member_id` integer REFERENCES `household_members`(`id`) ON DELETE SET NULL,
  `created_at` integer NOT NULL,
  `updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `recipes_household_idx` ON `recipes` (`household_id`);
--> statement-breakpoint
CREATE TABLE `recipe_ingredients` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `recipe_id` integer NOT NULL REFERENCES `recipes`(`id`) ON DELETE CASCADE,
  `product_id` integer NOT NULL REFERENCES `products`(`id`),
  `position` integer NOT NULL CHECK (`position` >= 0),
  `quantity_value` real CHECK (`quantity_value` IS NULL OR `quantity_value` >= 0),
  `unit_code` text REFERENCES `units`(`code`) ON DELETE SET NULL,
  `optional` integer DEFAULT false NOT NULL,
  `note` text,
  UNIQUE (`recipe_id`, `position`),
  CHECK ((`quantity_value` IS NULL AND `unit_code` IS NULL) OR (`quantity_value` IS NOT NULL AND `unit_code` IS NOT NULL)),
  CHECK (`optional` IN (0, 1))
);
--> statement-breakpoint
CREATE TABLE `recipe_steps` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `recipe_id` integer NOT NULL REFERENCES `recipes`(`id`) ON DELETE CASCADE,
  `position` integer NOT NULL CHECK (`position` >= 0),
  `instruction` text NOT NULL,
  UNIQUE (`recipe_id`, `position`)
);
--> statement-breakpoint
CREATE TABLE `recipe_reviews` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `recipe_id` integer NOT NULL REFERENCES `recipes`(`id`) ON DELETE CASCADE,
  `member_id` integer NOT NULL REFERENCES `household_members`(`id`) ON DELETE CASCADE,
  `rating` integer NOT NULL CHECK (`rating` BETWEEN 1 AND 5),
  `comment` text,
  `created_at` integer NOT NULL,
  `updated_at` integer NOT NULL,
  UNIQUE (`recipe_id`, `member_id`)
);
--> statement-breakpoint
CREATE TABLE `shopping_lists` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `household_id` integer NOT NULL REFERENCES `households`(`id`) ON DELETE CASCADE,
  `name` text NOT NULL,
  `system_key` text CHECK (`system_key` IS NULL OR `system_key` = 'grocery'),
  `created_at` integer NOT NULL,
  `updated_at` integer NOT NULL,
  UNIQUE (`household_id`, `name`),
  UNIQUE (`household_id`, `system_key`)
);
--> statement-breakpoint
CREATE TABLE `shopping_list_items` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `shopping_list_id` integer NOT NULL REFERENCES `shopping_lists`(`id`) ON DELETE CASCADE,
  `product_id` integer NOT NULL REFERENCES `products`(`id`),
  `quantity_value` real NOT NULL CHECK (`quantity_value` >= 0),
  `unit_code` text NOT NULL REFERENCES `units`(`code`),
  `note` text,
  `revision` integer DEFAULT 0 NOT NULL,
  `checked_at` integer,
  `checked_by_member_id` integer REFERENCES `household_members`(`id`) ON DELETE SET NULL,
  `created_at` integer NOT NULL,
  `updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `inventory_items` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `household_id` integer NOT NULL REFERENCES `households`(`id`) ON DELETE CASCADE,
  `product_id` integer NOT NULL REFERENCES `products`(`id`),
  `revision` integer DEFAULT 1 NOT NULL,
  `quantity_value` real NOT NULL CHECK (`quantity_value` >= 0),
  `unit_code` text NOT NULL REFERENCES `units`(`code`),
  `expiration_date` text,
  `note` text,
  `created_at` integer NOT NULL,
  `updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `todo_recurrences` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `household_id` integer NOT NULL REFERENCES `households`(`id`) ON DELETE CASCADE,
  `title` text NOT NULL,
  `default_assignee_member_id` integer REFERENCES `household_members`(`id`) ON DELETE SET NULL,
  `start_date` text NOT NULL,
  `recurrence_rule` text NOT NULL,
  `end_date` text,
  `active` integer DEFAULT true NOT NULL,
  `created_at` integer NOT NULL,
  `updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `todos` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `household_id` integer NOT NULL REFERENCES `households`(`id`) ON DELETE CASCADE,
  `recurrence_id` integer REFERENCES `todo_recurrences`(`id`) ON DELETE CASCADE,
  `occurrence_date` text,
  `title` text NOT NULL,
  `assignee_member_id` integer REFERENCES `household_members`(`id`) ON DELETE SET NULL,
  `due_date` text,
  `status` text NOT NULL CHECK (`status` IN ('open', 'completed', 'cancelled')),
  `completed_at` integer,
  `completed_by_member_id` integer REFERENCES `household_members`(`id`) ON DELETE SET NULL,
  `created_at` integer NOT NULL,
  `updated_at` integer NOT NULL,
  UNIQUE (`recurrence_id`, `occurrence_date`)
);
--> statement-breakpoint
CREATE TABLE `meal_plan_items` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `household_id` integer NOT NULL REFERENCES `households`(`id`) ON DELETE CASCADE,
  `planned_date` text NOT NULL,
  `meal_slot` text NOT NULL CHECK (`meal_slot` IN ('breakfast', 'lunch', 'dinner')),
  `recipe_id` integer NOT NULL REFERENCES `recipes`(`id`) ON DELETE CASCADE,
  `servings` real NOT NULL CHECK (`servings` > 0),
  `created_by_member_id` integer REFERENCES `household_members`(`id`) ON DELETE SET NULL,
  `note` text,
  `created_at` integer NOT NULL,
  `updated_at` integer NOT NULL,
  UNIQUE (`household_id`, `planned_date`, `meal_slot`)
);
--> statement-breakpoint
CREATE INDEX `inventory_items_household_idx` ON `inventory_items` (`household_id`);
--> statement-breakpoint
CREATE INDEX `shopping_lists_household_idx` ON `shopping_lists` (`household_id`);
--> statement-breakpoint
CREATE INDEX `todos_household_due_date_idx` ON `todos` (`household_id`, `due_date`);
--> statement-breakpoint
CREATE INDEX `meal_plan_household_date_idx` ON `meal_plan_items` (`household_id`, `planned_date`);
--> statement-breakpoint
CREATE TRIGGER `prevent_system_shopping_list_delete`
BEFORE DELETE ON `shopping_lists`
WHEN OLD.`system_key` = 'grocery'
BEGIN
  SELECT RAISE(ABORT, 'the grocery shopping list cannot be deleted');
END;
--> statement-breakpoint
INSERT INTO `units` (`code`, `name`, `symbol`, `dimension`, `base_multiplier`) VALUES
  ('mg', 'Milligram', 'mg', 'mass', 0.001),
  ('g', 'Gram', 'g', 'mass', 1),
  ('kg', 'Kilogram', 'kg', 'mass', 1000),
  ('ml', 'Milliliter', 'ml', 'volume', 1),
  ('cl', 'Centiliter', 'cl', 'volume', 10),
  ('l', 'Liter', 'l', 'volume', 1000),
  ('tsp', 'Teaspoon', 'tsp', 'volume', 5),
  ('tbsp', 'Tablespoon', 'tbsp', 'volume', 15),
  ('piece', 'Piece', 'pc', 'count', 1),
  ('pcs', 'Pieces', 'pcs', 'count', 1),
  ('dozen', 'Dozen', 'dozen', 'count', 12);

--> statement-breakpoint
CREATE TABLE grocery_operations (
 id text PRIMARY KEY NOT NULL,
 household_id integer NOT NULL REFERENCES households(id) ON DELETE CASCADE,
 preview_token text NOT NULL,
 decisions_json text NOT NULL,
 shopping_list_id integer NOT NULL,
 created_at integer NOT NULL,
 CONSTRAINT grocery_operations_household_preview_unique UNIQUE(household_id, preview_token)
);
--> statement-breakpoint
CREATE TABLE shopping_transfer_receipts (
 id text PRIMARY KEY NOT NULL,
 household_id integer NOT NULL REFERENCES households(id) ON DELETE CASCADE,
 source_item_id integer NOT NULL UNIQUE,
 source_revision integer NOT NULL,
 check_source integer NOT NULL DEFAULT 0 CHECK(check_source IN (0,1)),
 member_id integer,
 product_id integer NOT NULL,
 product_name text NOT NULL,
 quantity_value real NOT NULL CHECK(quantity_value >= 0),
 unit_code text NOT NULL REFERENCES units(code),
 expiration_date text,
 note text,
 inventory_item_id integer,
 created_at integer NOT NULL
);
--> statement-breakpoint
CREATE TRIGGER shopping_transfer_validate BEFORE INSERT ON shopping_transfer_receipts
WHEN NOT EXISTS (SELECT 1 FROM shopping_transfer_receipts WHERE source_item_id = NEW.source_item_id)
BEGIN
 SELECT CASE WHEN NOT EXISTS (
  SELECT 1 FROM shopping_list_items i JOIN shopping_lists l ON l.id = i.shopping_list_id
  WHERE i.id = NEW.source_item_id AND l.household_id = NEW.household_id
   AND i.product_id = NEW.product_id AND i.revision = NEW.source_revision
   AND (i.checked_at IS NOT NULL OR NEW.check_source = 1)
 ) THEN RAISE(ABORT, 'shopping transfer conflict: refresh and review checked items') END;
END;
--> statement-breakpoint
CREATE TRIGGER shopping_transfer_inventory AFTER INSERT ON shopping_transfer_receipts
BEGIN
 INSERT INTO inventory_items(household_id, product_id, quantity_value, unit_code, expiration_date, note, created_at, updated_at)
 VALUES(NEW.household_id, NEW.product_id, NEW.quantity_value, NEW.unit_code, NEW.expiration_date, NEW.note, NEW.created_at, NEW.created_at);
 UPDATE shopping_transfer_receipts SET inventory_item_id = last_insert_rowid() WHERE id = NEW.id;
 UPDATE shopping_list_items SET checked_at = NEW.created_at, checked_by_member_id = NEW.member_id,
  revision = revision + 1, updated_at = NEW.created_at WHERE id = NEW.source_item_id AND NEW.check_source = 1;
END;

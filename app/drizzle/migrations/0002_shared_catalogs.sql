CREATE TABLE `api_keys_user_owned` (
  `id` text PRIMARY KEY NOT NULL,
  `user_id` text NOT NULL REFERENCES `user`(`id`) ON DELETE cascade,
  `name` text NOT NULL,
  `key_prefix` text NOT NULL,
  `key_hash` text NOT NULL,
  `expires_at` integer NOT NULL,
  `last_used_at` integer,
  `revoked_at` integer,
  `created_at` integer NOT NULL
);
--> statement-breakpoint
INSERT INTO `api_keys_user_owned` (`id`, `user_id`, `name`, `key_prefix`, `key_hash`, `expires_at`, `last_used_at`, `revoked_at`, `created_at`)
SELECT `id`, `user_id`, `name`, `key_prefix`, `key_hash`, `expires_at`, `last_used_at`, `revoked_at`, `created_at` FROM `api_keys`;
--> statement-breakpoint
DROP TABLE `api_keys`;
--> statement-breakpoint
ALTER TABLE `api_keys_user_owned` RENAME TO `api_keys`;
--> statement-breakpoint
CREATE UNIQUE INDEX `api_keys_key_prefix_unique` ON `api_keys` (`key_prefix`);
--> statement-breakpoint
CREATE UNIQUE INDEX `api_keys_key_hash_unique` ON `api_keys` (`key_hash`);
--> statement-breakpoint
CREATE INDEX `api_keys_user_idx` ON `api_keys` (`user_id`);
--> statement-breakpoint
CREATE TABLE `catalogs` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`created_by_user_id` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`created_by_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE TABLE `catalog_members` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`catalog_id` integer NOT NULL,
	`user_id` text NOT NULL,
	`role` text NOT NULL,
	FOREIGN KEY (`catalog_id`) REFERENCES `catalogs`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "catalog_members_role_valid" CHECK("catalog_members"."role" IN ('owner', 'editor', 'viewer'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `catalog_members_catalog_user_unique` ON `catalog_members` (`catalog_id`,`user_id`);
--> statement-breakpoint
CREATE TABLE `household_catalogs` (
	`household_id` integer NOT NULL,
	`catalog_id` integer NOT NULL,
	`access_role` text DEFAULT 'viewer' NOT NULL,
	`is_default` integer DEFAULT false NOT NULL,
	FOREIGN KEY (`household_id`) REFERENCES `households`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`catalog_id`) REFERENCES `catalogs`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "household_catalogs_access_role_valid" CHECK("household_catalogs"."access_role" IN ('viewer', 'editor'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `household_catalogs_household_catalog_unique` ON `household_catalogs` (`household_id`,`catalog_id`);
--> statement-breakpoint
INSERT INTO catalogs(id,name,created_by_user_id,created_at)
SELECT h.id,h.name || ' catalog',(SELECT user_id FROM household_members WHERE household_id=h.id ORDER BY id LIMIT 1),h.created_at FROM households h;
--> statement-breakpoint
INSERT INTO catalog_members(catalog_id,user_id,role) SELECT household_id,user_id,CASE role WHEN 'owner' THEN 'owner' ELSE 'editor' END FROM household_members;
--> statement-breakpoint
INSERT INTO household_catalogs(household_id,catalog_id,is_default) SELECT id,id,1 FROM households;
--> statement-breakpoint
UPDATE household_catalogs SET access_role = 'editor' WHERE EXISTS (
  SELECT 1 FROM catalogs c JOIN household_members m ON m.user_id = c.created_by_user_id
  WHERE c.id = household_catalogs.catalog_id AND m.household_id = household_catalogs.household_id AND m.role = 'owner'
);
--> statement-breakpoint
-- Preserve AUTOINCREMENT history, including IDs of rows already deleted.
CREATE TABLE __catalog_sequences AS SELECT name,seq FROM sqlite_sequence
WHERE name IN ('products','recipes','recipe_ingredients','recipe_steps','recipe_reviews','inventory_items','shopping_list_items','meal_plan_items');
--> statement-breakpoint
CREATE TABLE __catalog_backup_products AS SELECT * FROM products;
--> statement-breakpoint
CREATE TABLE __catalog_backup_recipes AS SELECT * FROM recipes;
--> statement-breakpoint
CREATE TABLE __catalog_backup_recipe_ingredients AS SELECT * FROM recipe_ingredients;
--> statement-breakpoint
CREATE TABLE __catalog_backup_recipe_steps AS SELECT * FROM recipe_steps;
--> statement-breakpoint
CREATE TABLE __catalog_backup_recipe_reviews AS SELECT * FROM recipe_reviews;
--> statement-breakpoint
CREATE TABLE __catalog_backup_inventory_items AS SELECT * FROM inventory_items;
--> statement-breakpoint
CREATE TABLE __catalog_backup_shopping_list_items AS SELECT * FROM shopping_list_items;
--> statement-breakpoint
CREATE TABLE __catalog_backup_meal_plan_items AS SELECT * FROM meal_plan_items;
--> statement-breakpoint
DROP TABLE meal_plan_items;
--> statement-breakpoint
DROP TABLE shopping_list_items;
--> statement-breakpoint
DROP TABLE inventory_items;
--> statement-breakpoint
DROP TABLE recipe_reviews;
--> statement-breakpoint
DROP TABLE recipe_steps;
--> statement-breakpoint
DROP TABLE recipe_ingredients;
--> statement-breakpoint
DROP TABLE recipes;
--> statement-breakpoint
DROP TABLE products;
--> statement-breakpoint
CREATE TABLE `products` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`catalog_id` integer NOT NULL,
	`name` text NOT NULL,
	`normalized_name` text NOT NULL,
	`default_unit_code` text,
	`archived_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`catalog_id`) REFERENCES `catalogs`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`default_unit_code`) REFERENCES `units`(`code`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `products_catalog_idx` ON `products` (`catalog_id`);
--> statement-breakpoint
CREATE UNIQUE INDEX `products_catalog_normalized_name_unique` ON `products` (`catalog_id`,`normalized_name`);
--> statement-breakpoint
CREATE TABLE `recipes` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`catalog_id` integer NOT NULL,
	`name` text NOT NULL,
	`description` text,
	`servings` real NOT NULL,
	`created_by_user_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`catalog_id`) REFERENCES `catalogs`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`created_by_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "recipes_servings_positive" CHECK("recipes"."servings" > 0)
);
--> statement-breakpoint
CREATE INDEX `recipes_catalog_idx` ON `recipes` (`catalog_id`);
--> statement-breakpoint
CREATE TABLE `recipe_ingredients` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`recipe_id` integer NOT NULL,
	`product_id` integer NOT NULL,
	`position` integer NOT NULL,
	`quantity_value` real,
	`unit_code` text,
	`optional` integer DEFAULT false NOT NULL,
	`note` text,
	FOREIGN KEY (`recipe_id`) REFERENCES `recipes`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`unit_code`) REFERENCES `units`(`code`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "recipe_ingredients_position_nonnegative" CHECK("recipe_ingredients"."position" >= 0),
	CONSTRAINT "recipe_ingredients_quantity_nonnegative" CHECK("recipe_ingredients"."quantity_value" IS NULL OR "recipe_ingredients"."quantity_value" >= 0),
	CONSTRAINT "recipe_ingredients_quantity_unit_pair" CHECK(("recipe_ingredients"."quantity_value" IS NULL AND "recipe_ingredients"."unit_code" IS NULL) OR ("recipe_ingredients"."quantity_value" IS NOT NULL AND "recipe_ingredients"."unit_code" IS NOT NULL)),
	CONSTRAINT "recipe_ingredients_optional_boolean" CHECK("recipe_ingredients"."optional" IN (0, 1))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `recipe_ingredients_recipe_position_unique` ON `recipe_ingredients` (`recipe_id`,`position`);
--> statement-breakpoint
CREATE TABLE `recipe_steps` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`recipe_id` integer NOT NULL,
	`position` integer NOT NULL,
	`instruction` text NOT NULL,
	FOREIGN KEY (`recipe_id`) REFERENCES `recipes`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "recipe_steps_position_nonnegative" CHECK("recipe_steps"."position" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `recipe_steps_recipe_position_unique` ON `recipe_steps` (`recipe_id`,`position`);
--> statement-breakpoint
CREATE TABLE `recipe_reviews` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`recipe_id` integer NOT NULL,
	`user_id` text NOT NULL,
	`rating` integer NOT NULL,
	`comment` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`recipe_id`) REFERENCES `recipes`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "recipe_reviews_rating_range" CHECK("recipe_reviews"."rating" BETWEEN 1 AND 5)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `recipe_reviews_recipe_user_unique` ON `recipe_reviews` (`recipe_id`,`user_id`);
--> statement-breakpoint
CREATE TABLE `inventory_items` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`household_id` integer NOT NULL,
	`product_id` integer NOT NULL,
	`revision` integer DEFAULT 1 NOT NULL,
	`quantity_value` real NOT NULL,
	`unit_code` text NOT NULL,
	`expiration_date` text,
	`note` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`household_id`) REFERENCES `households`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`unit_code`) REFERENCES `units`(`code`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "inventory_items_quantity_nonnegative" CHECK("inventory_items"."quantity_value" >= 0)
);
--> statement-breakpoint
CREATE INDEX `inventory_items_household_idx` ON `inventory_items` (`household_id`);
--> statement-breakpoint
CREATE TABLE `shopping_list_items` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`shopping_list_id` integer NOT NULL,
	`product_id` integer NOT NULL,
	`quantity_value` real NOT NULL,
	`unit_code` text NOT NULL,
	`note` text,
	`revision` integer DEFAULT 0 NOT NULL,
	`checked_at` integer,
	`checked_by_member_id` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`shopping_list_id`) REFERENCES `shopping_lists`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`unit_code`) REFERENCES `units`(`code`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`checked_by_member_id`) REFERENCES `household_members`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "shopping_list_items_quantity_nonnegative" CHECK("shopping_list_items"."quantity_value" >= 0)
);
--> statement-breakpoint
CREATE TABLE `meal_plan_items` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`household_id` integer NOT NULL,
	`planned_date` text NOT NULL,
	`meal_slot` text NOT NULL,
	`recipe_id` integer NOT NULL,
	`servings` real NOT NULL,
	`created_by_member_id` integer,
	`note` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`household_id`) REFERENCES `households`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`recipe_id`) REFERENCES `recipes`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`created_by_member_id`) REFERENCES `household_members`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "meal_plan_items_slot_valid" CHECK("meal_plan_items"."meal_slot" IN ('breakfast', 'lunch', 'dinner')),
	CONSTRAINT "meal_plan_items_servings_positive" CHECK("meal_plan_items"."servings" > 0)
);
--> statement-breakpoint
CREATE INDEX `meal_plan_household_date_idx` ON `meal_plan_items` (`household_id`,`planned_date`);
--> statement-breakpoint
CREATE UNIQUE INDEX `meal_plan_items_household_date_slot_unique` ON `meal_plan_items` (`household_id`,`planned_date`,`meal_slot`);
--> statement-breakpoint
INSERT INTO products(id,catalog_id,name,normalized_name,default_unit_code,archived_at,created_at,updated_at) SELECT id,household_id,name,normalized_name,default_unit_code,archived_at,created_at,updated_at FROM __catalog_backup_products;
--> statement-breakpoint
DROP TABLE __catalog_backup_products;
--> statement-breakpoint
INSERT INTO recipes(id,catalog_id,name,description,servings,created_by_user_id,created_at,updated_at) SELECT b.id,b.household_id,b.name,b.description,b.servings,m.user_id,b.created_at,b.updated_at FROM __catalog_backup_recipes b LEFT JOIN household_members m ON m.id=b.created_by_member_id;
--> statement-breakpoint
DROP TABLE __catalog_backup_recipes;
--> statement-breakpoint
INSERT INTO recipe_ingredients SELECT * FROM __catalog_backup_recipe_ingredients;
--> statement-breakpoint
DROP TABLE __catalog_backup_recipe_ingredients;
--> statement-breakpoint
INSERT INTO recipe_steps SELECT * FROM __catalog_backup_recipe_steps;
--> statement-breakpoint
DROP TABLE __catalog_backup_recipe_steps;
--> statement-breakpoint
INSERT INTO recipe_reviews(id,recipe_id,user_id,rating,comment,created_at,updated_at) SELECT b.id,b.recipe_id,m.user_id,b.rating,b.comment,b.created_at,b.updated_at FROM __catalog_backup_recipe_reviews b JOIN household_members m ON m.id=b.member_id;
--> statement-breakpoint
DROP TABLE __catalog_backup_recipe_reviews;
--> statement-breakpoint
INSERT INTO inventory_items SELECT * FROM __catalog_backup_inventory_items;
--> statement-breakpoint
DROP TABLE __catalog_backup_inventory_items;
--> statement-breakpoint
INSERT INTO shopping_list_items SELECT * FROM __catalog_backup_shopping_list_items;
--> statement-breakpoint
DROP TABLE __catalog_backup_shopping_list_items;
--> statement-breakpoint
INSERT INTO meal_plan_items SELECT * FROM __catalog_backup_meal_plan_items;
--> statement-breakpoint
DROP TABLE __catalog_backup_meal_plan_items;
--> statement-breakpoint
UPDATE sqlite_sequence SET seq = max(seq, coalesce((SELECT seq FROM __catalog_sequences WHERE name = sqlite_sequence.name), seq))
WHERE name IN (SELECT name FROM __catalog_sequences);
--> statement-breakpoint
INSERT INTO sqlite_sequence(name,seq) SELECT name,seq FROM __catalog_sequences old
WHERE NOT EXISTS (SELECT 1 FROM sqlite_sequence current WHERE current.name = old.name);
--> statement-breakpoint
DROP TABLE __catalog_sequences;

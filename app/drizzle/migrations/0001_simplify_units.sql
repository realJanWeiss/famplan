UPDATE `products` SET `default_unit_code` = 'ml' WHERE `default_unit_code` = 'cl';
UPDATE `recipe_ingredients`
SET `quantity_value` = `quantity_value` * 10, `unit_code` = 'ml'
WHERE `unit_code` = 'cl';
UPDATE `inventory_items`
SET `quantity_value` = `quantity_value` * 10, `unit_code` = 'ml'
WHERE `unit_code` = 'cl';
UPDATE `shopping_list_items`
SET `quantity_value` = `quantity_value` * 10, `unit_code` = 'ml'
WHERE `unit_code` = 'cl';
UPDATE `shopping_transfer_receipts`
SET `quantity_value` = `quantity_value` * 10, `unit_code` = 'ml'
WHERE `unit_code` = 'cl';
UPDATE `products` SET `default_unit_code` = 'pcs' WHERE `default_unit_code` = 'dozen';
UPDATE `recipe_ingredients`
SET `quantity_value` = `quantity_value` * 12, `unit_code` = 'pcs'
WHERE `unit_code` = 'dozen';
UPDATE `inventory_items`
SET `quantity_value` = `quantity_value` * 12, `unit_code` = 'pcs'
WHERE `unit_code` = 'dozen';
UPDATE `shopping_list_items`
SET `quantity_value` = `quantity_value` * 12, `unit_code` = 'pcs'
WHERE `unit_code` = 'dozen';
UPDATE `shopping_transfer_receipts`
SET `quantity_value` = `quantity_value` * 12, `unit_code` = 'pcs'
WHERE `unit_code` = 'dozen';
DELETE FROM `units` WHERE `code` IN ('piece', 'cl', 'dozen');

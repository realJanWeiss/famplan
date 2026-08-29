CREATE TABLE IF NOT EXISTS households (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    timezone TEXT NOT NULL,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY,
    username TEXT NOT NULL UNIQUE,
    display_name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    disabled_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS household_members (
    id INTEGER PRIMARY KEY,
    household_id INTEGER NOT NULL REFERENCES households(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role TEXT NOT NULL,
    UNIQUE (household_id, user_id)
);

CREATE TABLE IF NOT EXISTS units (
    code TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    symbol TEXT NOT NULL,
    dimension TEXT NOT NULL CHECK (dimension IN ('mass', 'volume', 'count')),
    base_multiplier REAL NOT NULL CHECK (base_multiplier > 0)
);

CREATE TABLE IF NOT EXISTS products (
    id INTEGER PRIMARY KEY,
    household_id INTEGER NOT NULL REFERENCES households(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    normalized_name TEXT NOT NULL,
    default_unit_code TEXT REFERENCES units(code) ON DELETE SET NULL,
    archived_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE (household_id, normalized_name)
);

CREATE TABLE IF NOT EXISTS recipes (
    id INTEGER PRIMARY KEY,
    household_id INTEGER NOT NULL REFERENCES households(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    description TEXT,
    servings REAL NOT NULL CHECK (servings > 0),
    created_by_member_id INTEGER REFERENCES household_members(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS recipe_ingredients (
    id INTEGER PRIMARY KEY,
    recipe_id INTEGER NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
    product_id INTEGER NOT NULL REFERENCES products(id),
    position INTEGER NOT NULL CHECK (position >= 0),
    quantity_value REAL,
    unit_code TEXT REFERENCES units(code) ON DELETE SET NULL,
    optional INTEGER NOT NULL DEFAULT 0 CHECK (optional IN (0, 1)),
    note TEXT,
    UNIQUE (recipe_id, position),
    CHECK (quantity_value IS NULL OR quantity_value >= 0),
    CHECK ((quantity_value IS NULL AND unit_code IS NULL) OR (quantity_value IS NOT NULL AND unit_code IS NOT NULL))
);

CREATE TABLE IF NOT EXISTS recipe_steps (
    id INTEGER PRIMARY KEY,
    recipe_id INTEGER NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
    position INTEGER NOT NULL CHECK (position >= 0),
    instruction TEXT NOT NULL,
    UNIQUE (recipe_id, position)
);

CREATE TABLE IF NOT EXISTS recipe_reviews (
    id INTEGER PRIMARY KEY,
    recipe_id INTEGER NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
    member_id INTEGER NOT NULL REFERENCES household_members(id) ON DELETE CASCADE,
    rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
    comment TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE (recipe_id, member_id)
);

CREATE TABLE IF NOT EXISTS shopping_lists (
    id INTEGER PRIMARY KEY,
    household_id INTEGER NOT NULL REFERENCES households(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    system_key TEXT CHECK (system_key IS NULL OR system_key = 'grocery'),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE (household_id, name),
    UNIQUE (household_id, system_key)
);

CREATE TABLE IF NOT EXISTS shopping_list_items (
    id INTEGER PRIMARY KEY,
    shopping_list_id INTEGER NOT NULL REFERENCES shopping_lists(id) ON DELETE CASCADE,
    product_id INTEGER NOT NULL REFERENCES products(id),
    quantity_value REAL NOT NULL CHECK (quantity_value >= 0),
    unit_code TEXT NOT NULL REFERENCES units(code),
    note TEXT,
    checked_at TEXT,
    checked_by_member_id INTEGER REFERENCES household_members(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS inventory_items (
    id INTEGER PRIMARY KEY,
    household_id INTEGER NOT NULL REFERENCES households(id) ON DELETE CASCADE,
    product_id INTEGER NOT NULL REFERENCES products(id),
    source_shopping_item_id INTEGER REFERENCES shopping_list_items(id) ON DELETE SET NULL,
    quantity_value REAL NOT NULL CHECK (quantity_value >= 0),
    unit_code TEXT NOT NULL REFERENCES units(code),
    expiration_date TEXT,
    note TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS todo_recurrences (
    id INTEGER PRIMARY KEY,
    household_id INTEGER NOT NULL REFERENCES households(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    default_assignee_member_id INTEGER REFERENCES household_members(id) ON DELETE SET NULL,
    start_date TEXT NOT NULL,
    recurrence_rule TEXT NOT NULL,
    end_date TEXT,
    active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS todos (
    id INTEGER PRIMARY KEY,
    household_id INTEGER NOT NULL REFERENCES households(id) ON DELETE CASCADE,
    recurrence_id INTEGER REFERENCES todo_recurrences(id) ON DELETE CASCADE,
    occurrence_date TEXT,
    title TEXT NOT NULL,
    assignee_member_id INTEGER REFERENCES household_members(id) ON DELETE SET NULL,
    due_date TEXT,
    status TEXT NOT NULL CHECK (status IN ('open', 'completed', 'cancelled')),
    completed_at TEXT,
    completed_by_member_id INTEGER REFERENCES household_members(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE (recurrence_id, occurrence_date)
);

CREATE TABLE IF NOT EXISTS meal_plan_items (
    id INTEGER PRIMARY KEY,
    household_id INTEGER NOT NULL REFERENCES households(id) ON DELETE CASCADE,
    planned_date TEXT NOT NULL,
    meal_slot TEXT NOT NULL CHECK (meal_slot IN ('breakfast', 'lunch', 'dinner')),
    recipe_id INTEGER NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
    servings REAL NOT NULL CHECK (servings > 0),
    created_by_member_id INTEGER REFERENCES household_members(id) ON DELETE SET NULL,
    note TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE (household_id, planned_date, meal_slot)
);

CREATE INDEX IF NOT EXISTS idx_products_household ON products (household_id);
CREATE INDEX IF NOT EXISTS idx_recipes_household ON recipes (household_id);
CREATE INDEX IF NOT EXISTS idx_inventory_household ON inventory_items (household_id);
CREATE INDEX IF NOT EXISTS idx_shopping_lists_household ON shopping_lists (household_id);
CREATE INDEX IF NOT EXISTS idx_todos_household_due_date ON todos (household_id, due_date);
CREATE INDEX IF NOT EXISTS idx_meal_plan_household_date ON meal_plan_items (household_id, planned_date);

CREATE TRIGGER IF NOT EXISTS prevent_system_shopping_list_delete
BEFORE DELETE ON shopping_lists
WHEN OLD.system_key = 'grocery'
BEGIN
    SELECT RAISE(ABORT, 'the grocery shopping list cannot be deleted');
END;

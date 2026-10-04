import process from "node:process";
import { authorizeMcp } from "./mcp-oauth.ts";

type McpMessage = {
  error?: { message?: string };
  result?: { isError?: boolean; content?: Array<{ type?: string; text?: string }> };
};

type Product = {
  id: number;
  name: string;
  normalized_name: string;
  default_unit_code: string | null;
};

type InventoryItem = {
  id: number;
  product_id: number;
  quantity_value: number;
  unit_code: string;
  note: string | null;
};

type Recipe = { id: number; name: string };
type ShoppingList = {
  id: number;
  name: string;
  items: Array<{ product_id: number; checked_at: string | null }>;
};
type Todo = { id: number; title: string };
type MealPlanItem = { id: number; planned_date: string; meal_slot: string };

function parseArguments() {
  const options = {
    baseURL: "http://127.0.0.1:5173",
    username: "jan",
    password: "jan-password",
  };
  const args = process.argv.slice(2).filter((argument) => argument !== "--");
  for (let index = 0; index < args.length; index += 2) {
    const flag = args[index];
    const value = args[index + 1];
    if (!value) throw new Error(`Missing value for ${flag ?? "argument"}`);
    if (flag === "--base-url") options.baseURL = value;
    else if (flag === "--username") options.username = value;
    else if (flag === "--password") options.password = value;
    else throw new Error(`Unknown argument: ${flag}`);
  }

  const url = new URL(options.baseURL);
  const localHosts = new Set(["localhost", "127.0.0.1", "[::1]"]);
  if (url.protocol !== "http:" || !localHosts.has(url.hostname) || url.username || url.password) {
    throw new Error("seed-ui-demo only accepts a plain HTTP localhost base URL");
  }
  url.pathname = "/";
  url.search = "";
  url.hash = "";
  return { ...options, baseURL: url.toString().replace(/\/$/, "") };
}

function cookieHeader(headers: Headers) {
  const values =
    "getSetCookie" in headers && typeof headers.getSetCookie === "function"
      ? headers.getSetCookie()
      : [headers.get("set-cookie")].filter((value): value is string => value !== null);
  const cookie = values.map((value) => value.split(";", 1)[0]).join("; ");
  if (!cookie) throw new Error("Sign-in response did not set a session cookie");
  return cookie;
}

function todayInVienna() {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: "Europe/Vienna",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const value = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value;
  return `${value("year")}-${value("month")}-${value("day")}`;
}

function addDays(date: string, days: number) {
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

const options = parseArguments();
const signIn = await fetch(`${options.baseURL}/api/auth/sign-in/username`, {
  method: "POST",
  headers: { "Content-Type": "application/json", Origin: options.baseURL },
  body: JSON.stringify({ username: options.username, password: options.password }),
});
if (!signIn.ok) throw new Error(`Sign-in failed with HTTP ${signIn.status}`);
const cookie = cookieHeader(signIn.headers);
const credentials = await authorizeMcp(options.baseURL, cookie, "Famplan UI demo seeder");
let requestID = 0;
let householdId: number | undefined;
let catalogId: number | undefined;

async function callTool<Result>(name: string, args: Record<string, unknown>): Promise<Result> {
  if (name !== "me") {
    const catalogTool =
      /^(?:list_products|create_product|update_product|list_recipes|create_recipe|update_recipe)$/.test(
        name,
      );
    args = {
      ...args,
      ...(catalogTool ? { catalog_id: catalogId } : { household_id: householdId }),
    };
  }
  const response = await fetch(`${options.baseURL}/mcp`, {
    method: "POST",
    headers: {
      Accept: "application/json, text/event-stream",
      "Content-Type": "application/json",
      Authorization: `Bearer ${credentials.accessToken}`,
      Origin: options.baseURL,
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: ++requestID,
      method: "tools/call",
      params: { name, arguments: args },
    }),
  });
  if (!response.ok) throw new Error(`${name} failed with HTTP ${response.status}`);
  const message = (await response.json()) as McpMessage;
  const text = message.result?.content?.find((item) => item.type === "text")?.text;
  if (message.error || message.result?.isError || text === undefined) {
    throw new Error(`${name} failed: ${text ?? message.error?.message ?? "unknown MCP error"}`);
  }
  return JSON.parse(text) as Result;
}

const identity = await callTool<{
  households: Array<{ id: number }>;
  catalogs: Array<{ id: number; household_ids: number[]; role: string }>;
}>("me", {});
householdId = identity.households[0]?.id;
catalogId = identity.catalogs.find(
  (item) => item.household_ids.includes(householdId!) && ["owner", "editor"].includes(item.role),
)?.id;
if (!householdId || !catalogId)
  throw new Error("Demo seeding requires a household linked to an editable catalog");

const normalizedName = (value: string) => value.trim().replace(/\s+/g, " ").toLowerCase();
const productList = await callTool<{ products: Product[] }>("list_products", {
  include_archived: true,
});

async function ensureProduct(name: string, defaultUnitCode: string) {
  const existing = productList.products.find(
    (product) => product.normalized_name === normalizedName(name),
  );
  if (existing) return existing;
  const created = await callTool<Product>("create_product", {
    name,
    default_unit_code: defaultUnitCode,
  });
  productList.products.push(created);
  return created;
}

const productDefinitions = [
  ["Bananas", "pcs"],
  ["Flour", "g"],
  ["Eggs", "pcs"],
  ["Milk", "ml"],
  ["Spinach", "g"],
  ["Tomatoes", "g"],
  ["Pasta", "g"],
  ["Oat drink", "l"],
] as const;
const products = new Map<string, Product>();
for (const [name, unit] of productDefinitions) products.set(name, await ensureProduct(name, unit));
const product = (name: string) => {
  const value = products.get(name);
  if (!value) throw new Error(`Missing fixture product ${name}`);
  return value;
};

const today = todayInVienna();
const inventoryList = await callTool<{ items: InventoryItem[] }>("list_inventory", {});
const inventoryDefinitions = [
  { product: "Bananas", quantity: 3, unit: "pcs", expiry: null, note: "UI demo · fruit bowl" },
  {
    product: "Bananas",
    quantity: 100,
    unit: "g",
    expiry: addDays(today, 2),
    note: "UI demo · peeled",
  },
  { product: "Flour", quantity: 500, unit: "g", expiry: null, note: "UI demo · pantry" },
  {
    product: "Eggs",
    quantity: 4,
    unit: "pcs",
    expiry: addDays(today, 2),
    note: "UI demo · older batch",
  },
  {
    product: "Eggs",
    quantity: 6,
    unit: "pcs",
    expiry: addDays(today, 9),
    note: "UI demo · newer batch",
  },
  {
    product: "Spinach",
    quantity: 200,
    unit: "g",
    expiry: addDays(today, 1),
    note: "UI demo · opened bag",
  },
] as const;
for (const item of inventoryDefinitions) {
  const productID = product(item.product).id;
  const exists = inventoryList.items.some(
    (existing) =>
      existing.product_id === productID &&
      existing.quantity_value === item.quantity &&
      existing.unit_code === item.unit &&
      existing.note === item.note,
  );
  if (!exists) {
    inventoryList.items.push(
      await callTool<InventoryItem>("create_inventory_item", {
        product_id: productID,
        quantity_value: item.quantity,
        unit_code: item.unit,
        expiration_date: item.expiry,
        note: item.note,
      }),
    );
  }
}

const recipeList = await callTool<{ recipes: Recipe[] }>("list_recipes", {});
async function ensureRecipe(
  name: string,
  description: string,
  ingredients: Array<Record<string, unknown>>,
  steps: string[],
) {
  const existing = recipeList.recipes.find((recipe) => recipe.name === name);
  if (existing) return existing;
  const created = await callTool<Recipe>("create_recipe", {
    name,
    description,
    servings: 2,
    ingredients,
    steps: steps.map((instruction) => ({ instruction })),
  });
  recipeList.recipes.push(created);
  return created;
}

const bananaPancakes = await ensureRecipe(
  "Banana pancakes",
  "Soft pancakes that demonstrate an intentionally uncertain pieces-to-grams comparison.",
  [
    {
      product_id: product("Bananas").id,
      quantity_value: 300,
      unit_code: "g",
      optional: false,
      note: "mashed",
    },
    {
      product_id: product("Flour").id,
      quantity_value: 200,
      unit_code: "g",
      optional: false,
      note: null,
    },
    {
      product_id: product("Eggs").id,
      quantity_value: 2,
      unit_code: "pcs",
      optional: false,
      note: null,
    },
  ],
  ["Mash the bananas.", "Whisk in the eggs and flour.", "Cook small pancakes until golden."],
);
const tomatoPasta = await ensureRecipe(
  "Tomato pasta",
  "A quick lunch for the UI demo.",
  [
    {
      product_id: product("Pasta").id,
      quantity_value: 250,
      unit_code: "g",
      optional: false,
      note: null,
    },
    {
      product_id: product("Tomatoes").id,
      quantity_value: 300,
      unit_code: "g",
      optional: false,
      note: "chopped",
    },
  ],
  ["Boil the pasta.", "Cook the tomatoes, then toss together."],
);
const spinachOmelette = await ensureRecipe(
  "Spinach omelette",
  "Dinner using the eggs and use-first spinach.",
  [
    {
      product_id: product("Eggs").id,
      quantity_value: 4,
      unit_code: "pcs",
      optional: false,
      note: null,
    },
    {
      product_id: product("Spinach").id,
      quantity_value: 150,
      unit_code: "g",
      optional: false,
      note: null,
    },
  ],
  ["Wilt the spinach.", "Add beaten eggs and cook gently."],
);

const mealPlan = await callTool<{ items: MealPlanItem[] }>("list_meal_plan", {
  from_date: today,
  to_date: today,
});
const mealDefinitions = [
  ["breakfast", bananaPancakes.id, "UI demo · breakfast"],
  ["lunch", tomatoPasta.id, "UI demo · lunch"],
  ["dinner", spinachOmelette.id, "UI demo · dinner"],
] as const;
for (const [slot, recipeID, note] of mealDefinitions) {
  if (!mealPlan.items.some((item) => item.planned_date === today && item.meal_slot === slot)) {
    mealPlan.items.push(
      await callTool<MealPlanItem>("create_meal_plan_item", {
        planned_date: today,
        meal_slot: slot,
        recipe_id: recipeID,
        servings: 2,
        note,
      }),
    );
  }
}

const shopping = await callTool<{ lists: ShoppingList[] }>("list_shopping_lists", {});
let weekend = shopping.lists.find((list) => list.name === "Weekend market");
if (!weekend) {
  weekend = await callTool<ShoppingList>("create_shopping_list", { name: "Weekend market" });
}
for (const [name, quantity, unit, note] of [
  ["Oat drink", 1, "l", "UI demo · unsweetened"],
  ["Tomatoes", 500, "g", "UI demo · ripe"],
] as const) {
  const productID = product(name).id;
  if (!weekend.items.some((item) => item.product_id === productID && item.checked_at === null)) {
    await callTool("create_shopping_list_item", {
      shopping_list_id: weekend.id,
      product_id: productID,
      quantity_value: quantity,
      unit_code: unit,
      note,
    });
  }
}

const todoList = await callTool<{ todos: Todo[] }>("list_todos", {
  assignee_filter: "all",
  status_filter: "all",
});
for (const [title, dueDate] of [
  ["Take out recycling", today],
  ["Water the plants", today],
  ["Clean the fridge", addDays(today, 2)],
] as const) {
  if (!todoList.todos.some((todo) => todo.title === title)) {
    await callTool("create_todo", {
      title,
      assignee_member_id: null,
      due_date: dueDate,
      status: "open",
    });
  }
}

console.log(`UI demo scenario is ready at ${options.baseURL} for ${today}.`);

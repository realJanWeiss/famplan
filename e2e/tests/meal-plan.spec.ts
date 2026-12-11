import { expect, test } from "./helpers/fixtures";
import { callTool, toolData } from "./helpers/mcp";

test("meal-plan grocery preview follows the displayed week", async ({ page }) => {
  await page.goto("/app/meal-plan?date=2027-03-22");
  await page.getByText("Review groceries for these meals", { exact: true }).click();
  const grocery = page.getByRole("region", { name: "Build grocery list" });
  const from = grocery.getByLabel("From date", { exact: true });
  const to = grocery.getByLabel("To date", { exact: true });
  await expect(from).toHaveValue("2027-03-22");
  await expect(to).toHaveValue("2027-03-28");

  await grocery.getByRole("button", { name: "Preview grocery list" }).click();
  const preview = grocery.getByRole("heading", { name: /planned meals/ });
  await expect(preview).toBeVisible();
  await page.getByRole("button", { name: "Next week" }).click();
  await expect(from).toHaveValue("2027-03-29");
  await expect(to).toHaveValue("2027-04-04");
  await expect(preview).toHaveCount(0);

  await page.getByRole("button", { name: "Previous week" }).click();
  await expect(from).toHaveValue("2027-03-22");
  await expect(to).toHaveValue("2027-03-28");

  await page.getByLabel("Starting date").fill("2027-12-29");
  await expect(from).toHaveValue("2027-12-29");
  await expect(to).toHaveValue("2028-01-04");
});

test("meal planner keeps slots and recipe discovery within their available space", async ({
  page,
}) => {
  await expect(page.getByRole("heading", { name: "Today" })).toBeVisible();

  const recipeName = "Eierschwammerlsauce".repeat(4);
  const recipe = toolData<{ id: number }>(
    await callTool(page.request, "create_recipe", {
      name: recipeName,
      servings: 4,
      ingredients: [],
      steps: [],
    }),
  );
  try {
    toolData(
      await callTool(page.request, "create_meal_plan_item", {
        planned_date: "2027-02-01",
        meal_slot: "lunch",
        recipe_id: recipe.id,
        servings: 4,
        note: "A long family meal note with a link: https://example.com/" + "recipe".repeat(30),
      }),
    );
    await page.goto("/app/meal-plan?date=2027-02-01");
    const plannedSlot = page.getByRole("button", { name: `Lunch ${recipeName}`, exact: false });
    await expect(plannedSlot).toBeVisible();
    await plannedSlot.click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.getByRole("button", { name: "Close sheet" }).click();
    await expect(page.getByRole("dialog")).toBeHidden();
    const agenda = page.getByRole("heading", { name: "This week", exact: true }).locator("..");
    const discovery = page.getByRole("complementary").filter({
      has: page.getByRole("heading", { name: "Find your next meal" }),
    });

    for (const { width, fontSize } of [
      ...[320, 390, 760, 761, 900, 1024, 1280, 1440, 1852].map((width) => ({
        width,
        fontSize: 16,
      })),
      { width: 1280, fontSize: 20 },
    ]) {
      await page.setViewportSize({ width, height: 1000 });
      await page.evaluate((size) => {
        document.documentElement.style.fontSize = `${size}px`;
      }, fontSize);
      const agendaBox = (await agenda.boundingBox())!;
      const discoveryBox = (await discovery.boundingBox())!;
      expect(
        discoveryBox.x >= agendaBox.x + agendaBox.width - 1 ||
          discoveryBox.y >= agendaBox.y + agendaBox.height - 1,
        `Panels overlap at ${width}px with ${fontSize}px text`,
      ).toBe(true);
      expect(await plannedSlot.evaluate((slot) => slot.scrollWidth <= slot.clientWidth)).toBe(true);
      expect(await discovery.evaluate((panel) => panel.scrollWidth <= panel.clientWidth)).toBe(
        true,
      );
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      ).toBe(true);
      const emptySlot = page
        .getByRole("button", { name: "Breakfast Plan a meal", exact: true })
        .first();
      expect((await emptySlot.locator("strong").boundingBox())!.width).toBeGreaterThanOrEqual(120);

      const picker = page.getByRole("button", { name: "Tue 2", exact: true });
      if (await picker.isVisible()) {
        await picker.click();
        await expect(plannedSlot).toBeHidden();
        await page.getByRole("button", { name: "Mon 1", exact: true }).click();
        await expect(plannedSlot).toBeVisible();
      }
    }
  } finally {
    toolData(await callTool(page.request, "delete_recipe", { recipe_id: recipe.id }));
  }
});

test("meal plans share MCP and browser behavior", async ({ page }) => {
  const hydrationErrors: string[] = [];
  page.on("pageerror", (error) => {
    if (error.message.includes("Hydration failed")) hydrationErrors.push(error.message);
  });
  await expect(page.getByRole("heading", { name: "Today" })).toBeVisible();

  const recipe = toolData<{ id: number }>(
    await callTool(page.request, "create_recipe", {
      name: "Meal plan acceptance recipe",
      servings: 4,
      ingredients: [],
      steps: [],
    }),
  );
  const planned = toolData<Record<string, any>>(
    await callTool(page.request, "create_meal_plan_item", {
      planned_date: "2026-09-12",
      meal_slot: "dinner",
      recipe_id: recipe.id,
      servings: 3,
      note: "Invite grandparents",
    }),
  );
  expect(planned).toMatchObject({
    planned_date: "2026-09-12",
    meal_slot: "dinner",
    recipe_id: recipe.id,
    servings: 3,
  });

  const duplicate = await callTool(page.request, "create_meal_plan_item", {
    planned_date: "2026-09-12",
    meal_slot: "dinner",
    recipe_id: recipe.id,
    servings: 4,
  });
  expect(duplicate.result?.isError).toBe(true);

  await page.goto("/app/meal-plan?date=2026-09-12");
  await expect(page.getByRole("heading", { name: "Meals", exact: true })).toBeVisible();
  await expect(
    page.getByRole("button", { name: /Dinner Meal plan acceptance recipe/ }),
  ).toBeVisible();
  await page.getByRole("button", { name: /Dinner Meal plan acceptance recipe/ }).click();
  await page.getByLabel("Planned date").fill("2026-09-13");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();

  const updated = toolData<Record<string, any>>(
    await callTool(page.request, "list_meal_plan", {
      from_date: "2026-09-13",
      to_date: "2026-09-13",
    }),
  );
  expect(updated.items).toHaveLength(1);
  expect(updated.items[0]).toMatchObject({ planned_date: "2026-09-13", servings: 3 });

  await page.getByRole("button", { name: /Dinner Meal plan acceptance recipe/ }).click();
  await page.getByRole("button", { name: "Remove planned meal" }).click();
  await expect(
    page.getByRole("button", { name: /Dinner Meal plan acceptance recipe/ }),
  ).toHaveCount(0);

  const secondPlanned = toolData<{ id: number }>(
    await callTool(page.request, "create_meal_plan_item", {
      planned_date: "2026-09-14",
      meal_slot: "lunch",
      recipe_id: recipe.id,
      servings: 4,
    }),
  );
  expect(secondPlanned.id).toBeGreaterThan(0);
  toolData(await callTool(page.request, "delete_recipe", { recipe_id: recipe.id }));
  const afterRecipeDelete = toolData<{ items: unknown[] }>(
    await callTool(page.request, "list_meal_plan", {}),
  );
  expect(afterRecipeDelete.items).toHaveLength(0);
  expect(hydrationErrors).toEqual([]);
});

test("recipe picker filters by name and supports keyboard selection", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole("heading", { name: "Today" })).toBeVisible();

  const soup = toolData<{ id: number }>(
    await callTool(page.request, "create_recipe", {
      name: "Roasted tomato soup",
      servings: 6,
      ingredients: [],
      steps: [],
    }),
  );
  const pasta = toolData<{ id: number }>(
    await callTool(page.request, "create_recipe", {
      name: "Lemon pasta",
      servings: 2,
      ingredients: [],
      steps: [],
    }),
  );

  await page.goto("/app/meal-plan?date=2026-09-15&slot=lunch");
  const picker = page.getByRole("combobox", { name: "Recipe", exact: true });
  const submit = page.getByRole("button", {
    name: "Add to meal plan",
    exact: true,
    includeHidden: true,
  });
  await expect(submit).toBeDisabled();
  await picker.fill("no matching recipe");
  await expect(page.getByText("No recipes found. Try a different name.")).toBeVisible();
  await expect(submit).toBeDisabled();

  await picker.fill("TOMATO");
  await expect(page.getByRole("option", { name: "Roasted tomato soup" })).toBeVisible();
  await expect(page.getByRole("option", { name: "Lemon pasta" })).toHaveCount(0);
  await picker.press("ArrowDown");
  await picker.press("Enter");
  await expect(picker).toHaveValue("Roasted tomato soup");
  await expect(page.getByLabel("Servings", { exact: true })).toHaveValue("6");
  await page.getByLabel("Servings", { exact: true }).fill("0");
  await submit.click();
  await expect(page.getByLabel("Servings", { exact: true })).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByLabel("Servings", { exact: true }).fill("6");
  await submit.click();
  await expect(page.getByRole("dialog")).toBeHidden();

  await page.getByRole("button", { name: /Lunch Roasted tomato soup/ }).click();
  await expect(picker).toHaveValue("Roasted tomato soup");
  await picker.fill("lemon");
  await picker.press("Escape");
  await expect(page.getByRole("dialog")).toBeVisible();
  await picker.fill("pasta");
  await page.getByRole("option", { name: "Lemon pasta" }).click();
  await expect(page.getByLabel("Servings", { exact: true })).toHaveValue("2");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();

  const planned = toolData<{ items: Array<{ recipe_id: number; servings: number }> }>(
    await callTool(page.request, "list_meal_plan", {
      from_date: "2026-09-15",
      to_date: "2026-09-15",
    }),
  );
  expect(planned.items).toMatchObject([{ recipe_id: pasta.id, servings: 2 }]);
  toolData(await callTool(page.request, "delete_recipe", { recipe_id: soup.id }));
  toolData(await callTool(page.request, "delete_recipe", { recipe_id: pasta.id }));
});

test("week queries and date changes preserve replacement checks outside the visible week", async ({
  page,
}) => {
  await expect(page.getByRole("heading", { name: "Today" })).toBeVisible();
  const source = toolData<{ id: number }>(
    await callTool(page.request, "create_recipe", {
      name: "Range source meal",
      servings: 2,
      ingredients: [],
      steps: [],
    }),
  );
  const target = toolData<{ id: number }>(
    await callTool(page.request, "create_recipe", {
      name: "Range occupied meal",
      servings: 2,
      ingredients: [],
      steps: [],
    }),
  );
  try {
    toolData(
      await callTool(page.request, "create_meal_plan_item", {
        planned_date: "2027-01-04",
        meal_slot: "lunch",
        recipe_id: source.id,
        servings: 2,
      }),
    );
    toolData(
      await callTool(page.request, "create_meal_plan_item", {
        planned_date: "2027-01-18",
        meal_slot: "lunch",
        recipe_id: target.id,
        servings: 2,
      }),
    );
    await page.goto("/app/meal-plan?date=2027-01-04");
    const sourceSlot = page.getByRole("button", { name: /Lunch Range source meal/ });
    const occupiedSlot = page.getByRole("button", { name: /Lunch Range occupied meal/ });
    await expect(sourceSlot).toBeVisible();
    await expect(occupiedSlot).toHaveCount(0);
    await page.getByRole("button", { name: "Next week" }).click();
    await expect(sourceSlot).toHaveCount(0);
    await page.getByRole("button", { name: "Next week" }).click();
    await expect(occupiedSlot).toBeVisible();
    await page.getByRole("button", { name: "Previous week" }).click();
    await page.getByRole("button", { name: "Previous week" }).click();
    await sourceSlot.click();
    await page.getByLabel("Planned date").fill("");
    await expect(page.getByRole("button", { name: "Save changes" })).toBeDisabled();
    await page.getByLabel("Planned date").fill("2027-01-18");
    await expect(
      page.getByText("already fills lunch on 2027-01-18", { exact: false }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Replace Range occupied meal", exact: true }).click();
    await expect(page.getByRole("dialog")).toBeHidden();
    await expect(sourceSlot).toHaveCount(0);
    await page.getByRole("button", { name: "Next week" }).click();
    await page.getByRole("button", { name: "Next week" }).click();
    await expect(sourceSlot).toBeVisible();
    await expect(occupiedSlot).toHaveCount(0);
    const result = toolData<{ items: Array<{ recipe_id: number }> }>(
      await callTool(page.request, "list_meal_plan", {
        from_date: "2027-01-18",
        to_date: "2027-01-18",
      }),
    );
    expect(result.items.map((item) => item.recipe_id)).toEqual([source.id]);
  } finally {
    toolData(await callTool(page.request, "delete_recipe", { recipe_id: source.id }));
    toolData(await callTool(page.request, "delete_recipe", { recipe_id: target.id }));
  }
});

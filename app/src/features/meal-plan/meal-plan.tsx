import { recipesQueryOptions } from "../recipes/queries";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { Button } from "../../components/ui/button";
import { FormError } from "../../components/ui/text";
import { useSession } from "../auth/use-session";
import { mealPlanQueryOptions } from "./queries";
import type { MealPlanItem } from "./service";
import type { Recipe } from "../recipes/service";
import { GroceryBuilder } from "../shopping/grocery-builder";
import { PlanMealSheet } from "./plan-meal-sheet";
import { addDays, householdToday } from "../../lib/dates";
import styles from "./meal-plan.module.css";

export function MealPlanPanel({
  initialDate,
  initialSlot,
}: {
  initialDate?: string;
  initialSlot?: string;
}) {
  const session = useSession();
  const householdID = session.household?.id;
  const [day, setDay] = useState(initialDate ?? householdToday(session.household?.timezone));
  const [selectedDay, setSelectedDay] = useState(day);
  const [planning, setPlanning] = useState(Boolean(initialSlot));
  const [selectedSlot, setSlot] = useState(initialSlot ?? "");
  const [selectedItem, setItem] = useState<MealPlanItem | undefined>();
  const [selectedRecipe, setRecipe] = useState<Recipe | undefined>();
  const [search, setSearch] = useState("");
  const weekEnd = addDays(day, 6);
  const meals = useQuery(mealPlanQueryOptions(householdID, day, weekEnd));
  const recipes = useQuery(recipesQueryOptions(householdID));
  const week = Array.from({ length: 7 }, (_, index) => addDays(day, index));
  function openSlot(date: string, slot: string, item?: MealPlanItem) {
    setSelectedDay(date);
    setSlot(slot);
    setItem(item);
    setRecipe(undefined);
    setPlanning(true);
  }
  return (
    <div className={styles.workspace}>
      <div className={styles.dayControls}>
        <Button
          variant="secondary"
          onClick={() => {
            const previous = addDays(day, -7);
            setDay(previous);
            setSelectedDay(previous);
          }}
        >
          <span aria-hidden="true">←</span> Previous week
        </Button>
        <label>
          Starting date
          <input
            type="date"
            value={day}
            onChange={(event) => {
              if (event.target.value) {
                setDay(event.target.value);
                setSelectedDay(event.target.value);
              }
            }}
          />
        </label>
        <Button
          variant="secondary"
          onClick={() => {
            const next = addDays(day, 7);
            setDay(next);
            setSelectedDay(next);
          }}
        >
          Next week <span aria-hidden="true">→</span>
        </Button>
      </div>
      <div className={styles.split}>
        <section className={styles.agendaPanel}>
          <h2>This week</h2>
          <p>Breakfast, lunch and dinner, one meal at a time.</p>
          <div className={styles.dayPicker} aria-label="Choose a day">
            {week.map((date) => (
              <button
                key={date}
                aria-pressed={selectedDay === date}
                onClick={() => setSelectedDay(date)}
              >
                {new Intl.DateTimeFormat("en-US", {
                  weekday: "short",
                  timeZone: "UTC",
                }).format(new Date(`${date}T12:00:00Z`))}{" "}
                {Number(date.slice(-2))}
              </button>
            ))}
          </div>
          {meals.isPending ? (
            <p>Loading meal plan…</p>
          ) : meals.isError ? (
            <FormError>{meals.error.message}</FormError>
          ) : (
            <div className={styles.agenda}>
              {week.map((date) => (
                <section className={styles.day} key={date} data-active={date === selectedDay}>
                  <h3>
                    {new Intl.DateTimeFormat("en-US", {
                      weekday: "long",
                      month: "short",
                      day: "numeric",
                      timeZone: "UTC",
                    }).format(new Date(`${date}T12:00:00Z`))}
                  </h3>
                  {["breakfast", "lunch", "dinner"].map((slot) => {
                    const meal = meals.data.items.find(
                      (item) => item.planned_date === date && item.meal_slot === slot,
                    );
                    return (
                      <button
                        className={styles.slot}
                        key={slot}
                        onClick={() => openSlot(date, slot, meal)}
                      >
                        <span>{slot[0].toUpperCase() + slot.slice(1)}</span>
                        <strong>
                          {meal?.recipe_name ?? (
                            <>
                              <span aria-hidden="true">+</span> Plan a meal
                            </>
                          )}
                        </strong>
                        {meal && (
                          <small>
                            {meal.servings} servings{meal.note ? ` · ${meal.note}` : ""}
                          </small>
                        )}
                      </button>
                    );
                  })}
                </section>
              ))}
            </div>
          )}
        </section>
        <aside className={styles.discovery}>
          <h2>Find your next meal</h2>
          <label>
            Search recipes
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search family favourites"
            />
          </label>
          {recipes.isPending ? (
            <p>Loading recipes…</p>
          ) : recipes.isError ? (
            <FormError>{recipes.error.message}</FormError>
          ) : (
            recipes.data.recipes
              .filter((recipe) => recipe.name.toLowerCase().includes(search.toLowerCase()))
              .map((recipe) => (
                <article className={styles.recipe} key={recipe.id}>
                  <h3>
                    <Link to="/app/recipes" search={{ view: "detail", recipe: recipe.id }}>
                      {recipe.name}
                    </Link>
                  </h3>
                  <p>
                    {recipe.servings} servings · {recipe.ingredients.length} ingredients
                  </p>
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setRecipe(recipe);
                      setItem(undefined);
                      setSlot("");
                      setPlanning(true);
                    }}
                  >
                    Plan this meal
                  </Button>
                </article>
              ))
          )}
          <Link to="/app/recipes" search={{ view: "new" }}>
            Create a recipe
          </Link>
          <p>
            Availability for individual recipes does not reserve stock. Review groceries for
            combined coverage.
          </p>
        </aside>
      </div>
      <details>
        <summary>Review groceries for these meals</summary>
        <GroceryBuilder key={day} initialFrom={day} initialTo={weekEnd} />
      </details>
      <PlanMealSheet
        open={planning}
        onOpenChange={setPlanning}
        item={selectedItem}
        recipe={selectedRecipe}
        initialDate={selectedDay}
        initialSlot={selectedSlot}
      />
    </div>
  );
}

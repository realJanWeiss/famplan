import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { BottomSheet } from "../../components/ui/bottom-sheet";
import { Button } from "../../components/ui/button";
import { Field } from "../../components/ui/field";
import { OptionField } from "../../components/ui/option-field";
import { FormError } from "../../components/ui/text";
import { useSession } from "../auth/use-session";
import { householdToday } from "../../lib/dates";
import { getRecipes } from "../recipes/server";
import type { Recipe } from "../recipes/service";
import type { MealPlanItem } from "./service";
import { mealPlanQueryOptions } from "./queries";
import { addMealPlanItem, editMealPlanItem, removeMealPlanItem } from "./server";
import styles from "./meal-plan.module.css";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  recipe?: Recipe;
  item?: MealPlanItem;
  initialDate?: string;
  initialSlot?: string;
  initialServings?: number;
};
export function PlanMealSheet(props: Props) {
  return (
    <BottomSheet
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={props.item ? "Edit planned meal" : "Plan this meal"}
    >
      {props.open && <PlanMealForm {...props} />}
    </BottomSheet>
  );
}
function PlanMealForm({
  onOpenChange,
  recipe,
  item,
  initialDate,
  initialSlot,
  initialServings,
}: Props) {
  const session = useSession();
  const householdID = session.household?.id;
  const cache = useQueryClient();
  const [date, setDate] = useState(
    item?.planned_date ?? initialDate ?? householdToday(session.household?.timezone),
  );
  const [slot, setSlot] = useState(item?.meal_slot ?? initialSlot ?? "");
  const [recipeID, setRecipeID] = useState(String(item?.recipe_id ?? recipe?.id ?? ""));
  const [servings, setServings] = useState(
    String(item?.servings ?? initialServings ?? recipe?.servings ?? 4),
  );
  const [note, setNote] = useState(item?.note ?? "");
  const meals = useQuery(mealPlanQueryOptions(householdID));
  const recipes = useQuery({
    queryKey: ["recipes", householdID],
    queryFn: () => getRecipes(),
    enabled: householdID !== undefined,
  });
  const recipeOptions = useMemo(
    () =>
      recipes.data?.recipes.map((candidate) => ({
        value: String(candidate.id),
        label: candidate.name,
      })) ?? [],
    [recipes.data],
  );
  const occupied = meals.data?.items.find(
    (meal) => meal.planned_date === date && meal.meal_slot === slot && meal.id !== item?.id,
  );
  const save = useMutation({
    mutationFn: async (replace: boolean) => {
      const data = {
        planned_date: date,
        meal_slot: slot,
        recipe_id: Number(recipeID),
        servings: Number(servings),
        note: note.trim() || null,
        ...(replace && occupied
          ? { replace_item_id: occupied.id, replace_updated_at: occupied.updated_at }
          : {}),
      };
      return item
        ? editMealPlanItem({ data: { ...data, mealPlanItemID: item.id } })
        : addMealPlanItem({ data });
    },
    onSuccess: async () => {
      await cache.invalidateQueries({ queryKey: ["meal-plan"] });
      onOpenChange(false);
    },
    onError: () => void cache.invalidateQueries({ queryKey: ["meal-plan"] }),
  });
  const remove = useMutation({
    mutationFn: () => removeMealPlanItem({ data: { mealPlanItemID: item!.id } }),
    onSuccess: async () => {
      await cache.invalidateQueries({ queryKey: ["meal-plan"] });
      onOpenChange(false);
    },
  });
  return (
    <form
      className={styles.sheetForm}
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate(Boolean(occupied));
      }}
    >
      <label>
        Planned date
        <input
          type="date"
          value={date}
          onChange={(event) => setDate(event.target.value)}
          required
        />
      </label>
      <label>
        Meal slot
        <select value={slot} onChange={(event) => setSlot(event.target.value)} required>
          <option value="">Choose breakfast, lunch or dinner</option>
          {["breakfast", "lunch", "dinner"].map((mealSlot) => (
            <option key={mealSlot} value={mealSlot}>
              {mealSlot[0].toUpperCase() + mealSlot.slice(1)}
            </option>
          ))}
        </select>
      </label>
      <Field.Root className={styles.recipeField}>
        <Field.Label>Recipe</Field.Label>
        <OptionField
          searchable
          options={recipeOptions}
          value={recipeID || null}
          onValueChange={(value) => {
            setRecipeID(value ?? "");
            const selected = recipes.data?.recipes.find(
              (candidate) => candidate.id === Number(value),
            );
            if (selected) setServings(String(selected.servings));
          }}
          searchPlaceholder={recipes.isPending ? "Loading recipes…" : "Search recipes…"}
          emptyMessage="No recipes found. Try a different name."
          disabled={!recipes.isSuccess}
          required
        />
      </Field.Root>
      {recipes.isSuccess && !recipes.data.recipes.length && (
        <Link to="/app/recipes" search={{ view: "new" }}>
          Create your first recipe
        </Link>
      )}
      <label>
        Servings
        <input
          type="number"
          min="0.01"
          step="any"
          value={servings}
          onChange={(event) => setServings(event.target.value)}
          required
        />
      </label>
      <label>
        Note
        <textarea value={note} onChange={(event) => setNote(event.target.value)} rows={2} />
      </label>
      {occupied && (
        <output>
          <strong>{occupied.recipe_name}</strong> already fills {slot} on {date}. Replace will
          remove that planned meal.
        </output>
      )}
      {(save.error || remove.error || meals.error || recipes.error) && (
        <FormError>
          {(save.error ?? remove.error ?? meals.error ?? recipes.error)?.message}
        </FormError>
      )}
      <div className={styles.formActions}>
        <Button
          type="submit"
          disabled={save.isPending || !meals.isSuccess || !recipes.isSuccess || !recipeID}
        >
          {save.isPending
            ? "Saving…"
            : occupied
              ? `Replace ${occupied.recipe_name}`
              : item
                ? "Save changes"
                : "Add to meal plan"}
        </Button>
        <Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>
          Cancel
        </Button>
      </div>
      {item && (
        <>
          <Link to="/app/recipes" search={{ view: "detail", recipe: item.recipe_id }}>
            Open recipe
          </Link>
          <Button
            type="button"
            variant="danger"
            disabled={remove.isPending}
            onClick={() => remove.mutate()}
          >
            Remove planned meal
          </Button>
        </>
      )}
    </form>
  );
}

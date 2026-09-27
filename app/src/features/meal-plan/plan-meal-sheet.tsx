import { useForm, useSelector } from "@tanstack/react-form";
import { Form } from "../../components/ui/form";
import { useMemo } from "react";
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
  const save = useMutation({
    mutationFn: (data: {
      planned_date: string;
      meal_slot: string;
      recipe_id: number;
      servings: number;
      note: string | null;
      replace_item_id?: number;
      replace_updated_at?: string;
    }) => {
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
  const form = useForm({
    defaultValues: {
      date: item?.planned_date ?? initialDate ?? householdToday(session.household?.timezone),
      slot: item?.meal_slot ?? initialSlot ?? "",
      recipeID: String(item?.recipe_id ?? recipe?.id ?? ""),
      servings: String(item?.servings ?? initialServings ?? recipe?.servings ?? 4),
      note: item?.note ?? "",
    },
    onSubmit: ({ value }) => {
      if (
        save.isPending ||
        !meals.isSuccess ||
        !recipes.isSuccess ||
        !value.recipeID ||
        value.date !== date
      )
        return;
      const occupied = meals.data.items.find(
        (meal) =>
          meal.planned_date === value.date && meal.meal_slot === value.slot && meal.id !== item?.id,
      );
      save.mutate({
        planned_date: value.date,
        meal_slot: value.slot,
        recipe_id: Number(value.recipeID),
        servings: Number(value.servings),
        note: value.note.trim() || null,
        ...(occupied
          ? { replace_item_id: occupied.id, replace_updated_at: occupied.updated_at }
          : {}),
      });
    },
  });
  const { date, slot, recipeID } = useSelector(form.store, (state) => state.values);
  const meals = useQuery(mealPlanQueryOptions(householdID, date, date));
  const occupied = meals.data?.items.find(
    (meal) => meal.planned_date === date && meal.meal_slot === slot && meal.id !== item?.id,
  );
  const remove = useMutation({
    mutationFn: () => removeMealPlanItem({ data: { mealPlanItemID: item!.id } }),
    onSuccess: async () => {
      await cache.invalidateQueries({ queryKey: ["meal-plan"] });
      onOpenChange(false);
    },
  });
  return (
    <Form formApi={form} className={styles.sheetForm}>
      <form.Field name="date">
        {(field) => (
          <Field.Root>
            <Field.Label>Planned date</Field.Label>
            <Field.Control
              type="date"
              value={field.state.value}
              onValueChange={field.handleChange}
              onBlur={field.handleBlur}
              required
            />
          </Field.Root>
        )}
      </form.Field>
      <form.Field name="slot">
        {(field) => (
          <Field.Root>
            <Field.Label>Meal slot</Field.Label>
            <OptionField
              value={field.state.value || null}
              onValueChange={(value) => field.handleChange(value ?? "")}
              onBlur={field.handleBlur}
              options={["breakfast", "lunch", "dinner"].map((value) => ({
                value,
                label: value[0].toUpperCase() + value.slice(1),
              }))}
              placeholder="Choose breakfast, lunch or dinner"
              required
            />
          </Field.Root>
        )}
      </form.Field>
      <form.Field name="recipeID">
        {(field) => (
          <Field.Root>
            <Field.Label>Recipe</Field.Label>
            <OptionField
              searchable
              options={recipeOptions}
              value={field.state.value || null}
              onValueChange={(value) => {
                field.handleChange(value ?? "");
                const selected = recipes.data?.recipes.find(
                  (candidate) => candidate.id === Number(value),
                );
                if (selected) form.setFieldValue("servings", String(selected.servings));
              }}
              onBlur={field.handleBlur}
              searchPlaceholder={recipes.isPending ? "Loading recipes…" : "Search recipes…"}
              emptyMessage="No recipes found. Try a different name."
              disabled={!recipes.isSuccess}
              required
            />
          </Field.Root>
        )}
      </form.Field>
      {recipes.isSuccess && !recipes.data.recipes.length && (
        <Link to="/app/recipes" search={{ view: "new" }}>
          Create your first recipe
        </Link>
      )}
      <form.Field name="servings">
        {(field) => (
          <Field.Root>
            <Field.Label>Servings</Field.Label>
            <Field.Control
              type="number"
              min="0.01"
              step="any"
              value={field.state.value}
              onValueChange={field.handleChange}
              onBlur={field.handleBlur}
              required
            />
          </Field.Root>
        )}
      </form.Field>
      <form.Field name="note">
        {(field) => (
          <Field.Root>
            <Field.Label>Note</Field.Label>
            <Field.Control
              render={<textarea rows={2} />}
              value={field.state.value}
              onValueChange={field.handleChange}
              onBlur={field.handleBlur}
            />
          </Field.Root>
        )}
      </form.Field>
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
    </Form>
  );
}

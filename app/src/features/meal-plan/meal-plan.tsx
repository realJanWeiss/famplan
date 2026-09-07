import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "@tanstack/react-form";
import { useState } from "react";
import { Button } from "../../components/ui/button";
import { Field } from "../../components/ui/field";
import { Form } from "../../components/ui/form";
import { OptionField } from "../../components/ui/option-field";
import { Panel } from "../../components/ui/panel";
import { SectionHeading } from "../../components/ui/section-heading";
import { FormError } from "../../components/ui/text";
import { useSession } from "../auth/use-session";
import { getRecipes } from "../recipes/server";
import { addMealPlanItem, editMealPlanItem, removeMealPlanItem } from "./server";
import { mealPlanQueryOptions } from "./queries";
import type { MealPlanInput } from "./schema";
import type { MealPlanItem } from "./service";
import styles from "./meal-plan.module.css";
import { GroceryBuilder } from "../shopping/grocery-builder";

type MealPlanFormValues = {
  plannedDate: string;
  mealSlot: string;
  recipeID: string;
  servings: string;
  note: string;
};

function emptyMealPlanForm(): MealPlanFormValues {
  return {
    plannedDate: "",
    mealSlot: "dinner",
    recipeID: "",
    servings: "4",
    note: "",
  };
}

function mealPlanFormValues(item: MealPlanItem): MealPlanFormValues {
  return {
    plannedDate: item.planned_date,
    mealSlot: item.meal_slot,
    recipeID: String(item.recipe_id),
    servings: String(item.servings),
    note: item.note ?? "",
  };
}

function mealPlanInput(values: MealPlanFormValues): MealPlanInput {
  return {
    planned_date: values.plannedDate,
    meal_slot: values.mealSlot,
    recipe_id: Number(values.recipeID),
    servings: Number(values.servings),
    note: values.note.trim() || null,
  };
}

function formatPlannedDate(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  return new Intl.DateTimeFormat(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, day)));
}

function slotLabel(slot: string) {
  return slot.slice(0, 1).toUpperCase() + slot.slice(1);
}

export function MealPlanPanel() {
  const queryClient = useQueryClient();
  const session = useSession();
  const householdID = session.household?.id;
  const [editingMealPlanItemID, setEditingMealPlanItemID] = useState<number | null>(null);
  const mealPlanQuery = useQuery(mealPlanQueryOptions(householdID));
  const recipesQuery = useQuery({
    queryKey: ["recipes", householdID],
    queryFn: () => getRecipes(),
    enabled: householdID !== undefined,
  });
  const saveMutation = useMutation({
    mutationFn: (values: MealPlanFormValues) =>
      editingMealPlanItemID === null
        ? addMealPlanItem({ data: mealPlanInput(values) })
        : editMealPlanItem({
            data: { mealPlanItemID: editingMealPlanItemID, ...mealPlanInput(values) },
          }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["meal-plan"] });
      resetForm();
    },
  });
  const deleteMutation = useMutation({
    mutationFn: (mealPlanItemID: number) => removeMealPlanItem({ data: { mealPlanItemID } }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["meal-plan"] });
      if (editingMealPlanItemID !== null) resetForm();
    },
  });
  const form = useForm({
    defaultValues: emptyMealPlanForm(),
    onSubmit: ({ value }) => saveMutation.mutateAsync(value),
  });

  function resetForm() {
    setEditingMealPlanItemID(null);
    form.reset(emptyMealPlanForm());
  }

  function editItem(item: MealPlanItem) {
    setEditingMealPlanItemID(item.id);
    const values = mealPlanFormValues(item);
    form.setFieldValue("plannedDate", values.plannedDate);
    form.setFieldValue("mealSlot", values.mealSlot);
    form.setFieldValue("recipeID", values.recipeID);
    form.setFieldValue("servings", values.servings);
    form.setFieldValue("note", values.note);
  }

  const items = mealPlanQuery.data?.items ?? [];
  const recipes = recipesQuery.data?.recipes ?? [];
  const recipeOptions = recipes.map((recipe) => ({
    value: String(recipe.id),
    label: recipe.name,
  }));
  const error = saveMutation.error ?? deleteMutation.error;

  return (
    <div className={styles.workspace}>
      <GroceryBuilder key={householdID} />
      <Panel variant="solid" aria-labelledby="meal-plan-editor-heading">
        <SectionHeading
          eyebrow="Make room for what matters"
          title={editingMealPlanItemID === null ? "Plan a meal" : "Edit planned meal"}
          titleId="meal-plan-editor-heading"
          aside="One recipe per meal slot."
        />

        <Form formApi={form} className={styles.form}>
          <form.Field name="plannedDate">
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
          <form.Field name="mealSlot">
            {(field) => (
              <Field.Root>
                <Field.Label>Meal slot</Field.Label>
                <OptionField
                  options={[
                    { value: "breakfast", label: "Breakfast" },
                    { value: "lunch", label: "Lunch" },
                    { value: "dinner", label: "Dinner" },
                  ]}
                  value={field.state.value}
                  onValueChange={(value) => field.handleChange(value ?? "")}
                  onBlur={field.handleBlur}
                  aria-label="Meal slot"
                />
              </Field.Root>
            )}
          </form.Field>
          <form.Field name="recipeID">
            {(field) => (
              <Field.Root>
                <Field.Label>Recipe</Field.Label>
                <OptionField
                  options={recipeOptions}
                  value={field.state.value}
                  onValueChange={(value) => field.handleChange(value ?? "")}
                  onBlur={field.handleBlur}
                  aria-label="Recipe"
                  placeholder={recipes.length ? "Choose a recipe" : "Add a recipe first"}
                  searchPlaceholder="Search recipes…"
                  emptyMessage="No recipes found."
                  searchable
                  disabled={recipes.length === 0}
                />
              </Field.Root>
            )}
          </form.Field>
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
              <Field.Root className={styles.noteField}>
                <Field.Label>Note</Field.Label>
                <Field.Control
                  value={field.state.value}
                  onValueChange={field.handleChange}
                  onBlur={field.handleBlur}
                  placeholder="e.g. guests are joining"
                />
              </Field.Root>
            )}
          </form.Field>
          {error instanceof Error && (
            <FormError className={styles.error}>{error.message}</FormError>
          )}
          <div className={styles.formActions}>
            <Button type="submit" disabled={saveMutation.isPending || recipes.length === 0}>
              {saveMutation.isPending
                ? "Saving…"
                : editingMealPlanItemID === null
                  ? "Add to meal plan"
                  : "Save changes"}
            </Button>
            {editingMealPlanItemID !== null && (
              <Button type="button" variant="secondary" onClick={resetForm}>
                Cancel
              </Button>
            )}
          </div>
        </Form>
      </Panel>

      <Panel variant="solid" aria-labelledby="meal-plan-list-heading">
        <SectionHeading
          eyebrow="Shared with your household"
          title="Your meal plan"
          titleId="meal-plan-list-heading"
          aside={`${items.length} ${items.length === 1 ? "meal" : "meals"}`}
        />
        {mealPlanQuery.isLoading ? (
          <p className={styles.empty}>Loading meal plan…</p>
        ) : items.length === 0 ? (
          <p className={styles.empty}>No meals planned yet. Add the first one above.</p>
        ) : (
          <ul className={styles.list}>
            {items.map((item) => (
              <li className={styles.card} key={item.id}>
                <div className={styles.cardDate}>
                  <strong>{formatPlannedDate(item.planned_date)}</strong>
                  <span>{item.planned_date}</span>
                </div>
                <div className={styles.cardContent}>
                  <span className={styles.cardSlot}>{slotLabel(item.meal_slot)}</span>
                  <h3>{item.recipe_name}</h3>
                  <p>
                    {item.servings} {item.servings === 1 ? "serving" : "servings"}
                    {item.note && ` · ${item.note}`}
                  </p>
                </div>
                <div className={styles.cardActions}>
                  <Button
                    type="button"
                    variant="secondary"
                    aria-label={`Edit ${item.recipe_name} ${item.planned_date} ${item.meal_slot}`}
                    onClick={() => editItem(item)}
                  >
                    Edit
                  </Button>
                  <Button
                    type="button"
                    variant="danger"
                    aria-label={`Remove ${item.recipe_name} ${item.planned_date} ${item.meal_slot}`}
                    disabled={deleteMutation.isPending}
                    onClick={() => deleteMutation.mutate(item.id)}
                  >
                    Remove
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}

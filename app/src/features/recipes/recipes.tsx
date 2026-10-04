import { collectionLabel } from "../auth/collection-label";
import { recipesQueryOptions } from "../recipes/queries";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "@tanstack/react-form";
import { useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { inventoryQueryOptions } from "../inventory/queries";
import { ingredientAvailability, roundQuantity } from "../products/quantity";
import { formatAmount } from "../products/format-unit";
import { householdToday } from "../../lib/dates";
import { PlanMealSheet } from "../meal-plan/plan-meal-sheet";
import { GroceryBuilder } from "../shopping/grocery-builder";
import { Button, getButtonClassName } from "../../components/ui/button";
import createActionStyles from "../../components/ui/list-create-action.module.css";
import { ConfirmationDialog } from "../../components/ui/confirmation-dialog";
import { Field } from "../../components/ui/field";
import { Form } from "../../components/ui/form";
import { OptionField } from "../../components/ui/option-field";
import { Panel } from "../../components/ui/panel";
import { SectionHeading } from "../../components/ui/section-heading";
import { FormError, Kicker } from "../../components/ui/text";
import { useSession } from "../auth/use-session";
import {
  addRecipe,
  editRecipe,
  removeRecipe,
  removeRecipeReview,
  saveRecipeReview,
} from "./server";
import { addProduct, getProducts } from "../products/server";
import { productsQueryOptions, unitsQueryOptions } from "../products/queries";
import type { Product } from "../products/service";
import type { RecipeInput } from "./schema";
import type { Recipe } from "./service";
import styles from "./recipes.module.css";

type RecipesPanelProps = {
  userID?: string;
  view?: "new" | "edit" | "detail" | "cook";
  recipeID?: number;
};

type IngredientDraft = {
  key: number;
  productID: string;
  quantity: string;
  unitCode: string;
  optional: boolean;
  note: string;
};

type RecipeFormValues = {
  name: string;
  description: string;
  servings: string;
  ingredients: IngredientDraft[];
  steps: string[];
};

type ReviewFormValues = {
  rating: string;
  comment: string;
};

let nextDraftKey = 1;

function emptyIngredient(): IngredientDraft {
  return {
    key: nextDraftKey++,
    productID: "",
    quantity: "",
    unitCode: "",
    optional: false,
    note: "",
  };
}

function ingredientDrafts(recipe: Recipe): IngredientDraft[] {
  return recipe.ingredients.map((ingredient) => ({
    key: nextDraftKey++,
    productID: String(ingredient.product_id),
    quantity: ingredient.quantity_value === null ? "" : String(ingredient.quantity_value),
    unitCode: ingredient.unit_code ?? "",
    optional: ingredient.optional,
    note: ingredient.note ?? "",
  }));
}

function recipeInput(values: RecipeFormValues): RecipeInput {
  return {
    name: values.name,
    description: values.description.trim() || null,
    servings: Number(values.servings),
    ingredients: values.ingredients.map((ingredient) => ({
      product_id: Number(ingredient.productID),
      quantity_value: ingredient.quantity.trim() === "" ? null : Number(ingredient.quantity),
      unit_code: ingredient.unitCode || null,
      optional: ingredient.optional,
      note: ingredient.note.trim() || null,
    })),
    steps: values.steps.map((instruction) => ({ instruction })),
  };
}

function emptyRecipeForm(): RecipeFormValues {
  return {
    name: "",
    description: "",
    servings: "4",
    ingredients: [],
    steps: [],
  };
}

function recipeFormValues(recipe: Recipe): RecipeFormValues {
  return {
    name: recipe.name,
    description: recipe.description ?? "",
    servings: String(recipe.servings),
    ingredients: ingredientDrafts(recipe),
    steps: recipe.steps.map((step) => step.instruction),
  };
}

function RecipeEditor({ initialRecipe, onDone }: { initialRecipe?: Recipe; onDone: () => void }) {
  const queryClient = useQueryClient();
  const session = useSession();
  const householdID = session.household?.id;
  const catalogID = initialRecipe?.catalog_id ?? session.catalog?.id;
  const [editingRecipeID, setEditingRecipeID] = useState<number | null>(initialRecipe?.id ?? null);

  const productsQuery = useQuery(productsQueryOptions(true, catalogID, "catalog", householdID));
  const unitsQuery = useQuery(unitsQueryOptions);
  const saveMutation = useMutation({
    mutationFn: (values: RecipeFormValues) =>
      editingRecipeID === null
        ? addRecipe({
            data: { ...recipeInput(values), householdId: householdID, catalogId: catalogID },
          })
        : editRecipe({
            data: {
              recipeID: editingRecipeID,
              householdId: householdID,
              ...recipeInput(values),
            },
          }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["recipes"] });
      resetForm();
    },
  });
  const form = useForm({
    defaultValues: initialRecipe ? recipeFormValues(initialRecipe) : emptyRecipeForm(),
    onSubmit: ({ value }) => saveMutation.mutateAsync(value),
  });
  const products = productsQuery.data?.products ?? [];
  const units = unitsQuery.data?.units ?? [];
  const productOptions = products.map((product) => ({
    value: String(product.id),
    label: `${product.name}${product.archived_at ? " (archived)" : ""}`,
  }));
  const unitOptions = units.map((unit) => ({
    value: unit.code,
    label: `${unit.name} (${unit.symbol})`,
  }));

  function resetForm() {
    setEditingRecipeID(null);
    form.reset(emptyRecipeForm());
    onDone();
  }

  return (
    <div className={styles.workspace}>
      <Panel aria-labelledby="recipe-editor-heading">
        <SectionHeading
          eyebrow="Build a family favourite"
          title={editingRecipeID === null ? "New recipe" : "Edit recipe"}
          titleId="recipe-editor-heading"
          aside="Ingredients can have an unspecified amount."
        />

        <Form formApi={form}>
          <div className={styles.coreFields}>
            <form.Field name="name">
              {(field) => (
                <Field.Root>
                  <Field.Label>Recipe name</Field.Label>
                  <Field.Control
                    value={field.state.value}
                    onValueChange={field.handleChange}
                    onBlur={field.handleBlur}
                    placeholder="e.g. Sunday tomato pasta"
                    required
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
          </div>
          <form.Field name="description">
            {(field) => (
              <Field.Root>
                <Field.Label>Description</Field.Label>
                <Field.Control
                  render={<textarea rows={2} />}
                  value={field.state.value}
                  onValueChange={field.handleChange}
                  onBlur={field.handleBlur}
                  placeholder="A short note about when or why your family makes it"
                />
              </Field.Root>
            )}
          </form.Field>

          <form.Field name="ingredients" mode="array">
            {(ingredientsField) => {
              const ingredients = ingredientsField.state.value;
              return (
                <div className={styles.builderSection}>
                  <SectionHeading
                    eyebrow="What goes in"
                    title="Ingredients"
                    titleAs="h3"
                    compact
                    aside={
                      <Button
                        type="button"
                        variant="secondary"
                        onClick={() => ingredientsField.pushValue(emptyIngredient())}
                      >
                        Add ingredient
                      </Button>
                    }
                  />
                  {ingredients.length === 0 ? (
                    <p className={styles.builderEmpty}>
                      No ingredients yet. Add the first one above.
                    </p>
                  ) : (
                    <div className={styles.ingredientEditor}>
                      {ingredients.map((ingredient, index) => (
                        <div className={styles.ingredientRow} key={ingredient.key}>
                          <form.Field name={`ingredients[${index}].productID`}>
                            {(field) => (
                              <Field.Root>
                                <Field.Label>Ingredient {index + 1}</Field.Label>
                                <OptionField
                                  options={productOptions}
                                  searchable
                                  value={field.state.value || null}
                                  onValueChange={(value) => field.handleChange(value ?? "")}
                                  onBlur={field.handleBlur}
                                  searchPlaceholder="Search products…"
                                  placeholder="Choose a product"
                                  emptyMessage="No products found."
                                  required
                                />
                                <CreateIngredientProduct
                                  products={products}
                                  catalogID={catalogID}
                                  householdID={householdID}
                                  onSelect={(id) => field.handleChange(String(id))}
                                />
                              </Field.Root>
                            )}
                          </form.Field>
                          <form.Field name={`ingredients[${index}].quantity`}>
                            {(field) => (
                              <Field.Root>
                                <Field.Label>Amount</Field.Label>
                                <Field.Control
                                  type="number"
                                  min="0"
                                  step="any"
                                  value={field.state.value}
                                  onValueChange={field.handleChange}
                                  onBlur={field.handleBlur}
                                  placeholder="Optional"
                                />
                              </Field.Root>
                            )}
                          </form.Field>
                          <form.Field name={`ingredients[${index}].unitCode`}>
                            {(field) => (
                              <Field.Root>
                                <Field.Label>Unit</Field.Label>
                                <OptionField
                                  options={unitOptions}
                                  value={field.state.value || null}
                                  onValueChange={(value) => field.handleChange(value ?? "")}
                                  onBlur={field.handleBlur}
                                  placeholder="Unspecified"
                                />
                              </Field.Root>
                            )}
                          </form.Field>
                          <form.Field name={`ingredients[${index}].optional`}>
                            {(field) => (
                              <Field.Root variant="inline" className={styles.optionalField}>
                                <Field.Control
                                  type="checkbox"
                                  checked={field.state.value}
                                  onChange={(event) =>
                                    field.handleChange(event.currentTarget.checked)
                                  }
                                  onBlur={field.handleBlur}
                                />
                                <Field.Label>Optional</Field.Label>
                              </Field.Root>
                            )}
                          </form.Field>
                          <form.Field name={`ingredients[${index}].note`}>
                            {(field) => (
                              <Field.Root className={styles.noteField}>
                                <Field.Label>Note</Field.Label>
                                <Field.Control
                                  value={field.state.value}
                                  onValueChange={field.handleChange}
                                  onBlur={field.handleBlur}
                                  placeholder="e.g. finely chopped"
                                />
                              </Field.Root>
                            )}
                          </form.Field>
                          <div className={styles.cardActions}>
                            <Button
                              type="button"
                              variant="secondary"
                              disabled={index === 0}
                              aria-label={`Move ingredient ${index + 1} up`}
                              onClick={() => ingredientsField.moveValue(index, index - 1)}
                            >
                              ↑
                            </Button>
                            <Button
                              type="button"
                              variant="secondary"
                              disabled={index === ingredients.length - 1}
                              aria-label={`Move ingredient ${index + 1} down`}
                              onClick={() => ingredientsField.moveValue(index, index + 1)}
                            >
                              ↓
                            </Button>
                          </div>
                          <Button
                            type="button"
                            variant="danger"
                            aria-label={`Remove ingredient ${index + 1}`}
                            onClick={() => ingredientsField.removeValue(index)}
                          >
                            Remove
                          </Button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            }}
          </form.Field>

          <form.Field name="steps" mode="array">
            {(stepsField) => {
              const steps = stepsField.state.value;
              return (
                <div className={styles.builderSection}>
                  <SectionHeading
                    eyebrow="How to make it"
                    title="Preparation steps"
                    titleAs="h3"
                    compact
                    aside={
                      <Button
                        type="button"
                        variant="secondary"
                        onClick={() => stepsField.pushValue("")}
                      >
                        Add step
                      </Button>
                    }
                  />
                  {steps.length === 0 ? (
                    <p className={styles.builderEmpty}>
                      No steps yet. Add the first instruction above.
                    </p>
                  ) : (
                    <ol className={styles.stepEditor}>
                      {steps.map((_, index) => (
                        <li key={index}>
                          <form.Field name={`steps[${index}]`}>
                            {(field) => (
                              <Field.Root>
                                <Field.Label>Step {index + 1}</Field.Label>
                                <Field.Control
                                  render={<textarea rows={2} />}
                                  value={field.state.value}
                                  onValueChange={field.handleChange}
                                  onBlur={field.handleBlur}
                                  required
                                />
                              </Field.Root>
                            )}
                          </form.Field>
                          <div className={styles.cardActions}>
                            <Button
                              type="button"
                              variant="secondary"
                              disabled={index === 0}
                              aria-label={`Move step ${index + 1} up`}
                              onClick={() => stepsField.moveValue(index, index - 1)}
                            >
                              ↑
                            </Button>
                            <Button
                              type="button"
                              variant="secondary"
                              disabled={index === steps.length - 1}
                              aria-label={`Move step ${index + 1} down`}
                              onClick={() => stepsField.moveValue(index, index + 1)}
                            >
                              ↓
                            </Button>
                          </div>
                          <Button
                            type="button"
                            variant="danger"
                            aria-label={`Remove step ${index + 1}`}
                            onClick={() => stepsField.removeValue(index)}
                          >
                            Remove
                          </Button>
                        </li>
                      ))}
                    </ol>
                  )}
                </div>
              );
            }}
          </form.Field>

          {saveMutation.error instanceof Error && (
            <FormError className={styles.error}>{saveMutation.error.message}</FormError>
          )}
          <div className={styles.formActions}>
            <Button type="submit" disabled={saveMutation.isPending}>
              {saveMutation.isPending
                ? "Saving…"
                : editingRecipeID === null
                  ? "Save recipe"
                  : "Save changes"}
            </Button>
            {
              <Button type="button" variant="secondary" onClick={resetForm}>
                Cancel
              </Button>
            }
          </div>
        </Form>
      </Panel>
    </div>
  );
}

type RecipeCardProps = {
  canEdit: boolean;
  recipe: Recipe;
  userID?: string;
  products: Product[];
  onEdit: (recipe: Recipe) => void;
  onDelete: (recipeID: number) => void;
};

function RecipeCard({ recipe, userID, canEdit, onEdit, onDelete }: RecipeCardProps) {
  const queryClient = useQueryClient();
  const householdID = useSession().household?.id;
  const existingReview = recipe.reviews.find((review) => review.user_id === userID);
  const reviewMutation = useMutation({
    mutationFn: (values: ReviewFormValues) =>
      saveRecipeReview({
        data: {
          recipeID: recipe.id,
          householdId: householdID,
          rating: Number(values.rating),
          comment: values.comment.trim() || null,
        },
      }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["recipes"] }),
  });
  const reviewForm = useForm({
    defaultValues: {
      rating: String(existingReview?.rating ?? 5),
      comment: existingReview?.comment ?? "",
    },
    onSubmit: ({ value }) => reviewMutation.mutateAsync(value),
  });
  const removeReviewMutation = useMutation({
    mutationFn: () =>
      removeRecipeReview({ data: { recipeID: recipe.id, householdId: householdID } }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["recipes"] }),
  });

  return (
    <article className={styles.card}>
      <div className={styles.details}>
        {recipe.ingredients.some((ingredient) => ingredient.optional || ingredient.note) && (
          <div>
            <Kicker>Ingredient notes & optional extras</Kicker>
            {
              <ul className={styles.ingredients}>
                {recipe.ingredients
                  .filter((ingredient) => ingredient.optional || ingredient.note)
                  .map((ingredient) => (
                    <li key={ingredient.id}>
                      <span>{ingredient.product_name}</span>
                      <span className={styles.quantity}>
                        {ingredient.quantity_value === null
                          ? "amount unspecified"
                          : formatAmount(ingredient.quantity_value, ingredient.unit_code)}
                        {ingredient.optional && " · optional"}
                        {ingredient.note && ` · ${ingredient.note}`}
                      </span>
                    </li>
                  ))}
              </ul>
            }
          </div>
        )}
        <div>
          <Kicker>Preparation steps</Kicker>
          {recipe.steps.length === 0 ? (
            <p className={styles.muted}>No preparation steps listed.</p>
          ) : (
            <ol className={styles.steps}>
              {recipe.steps.map((step) => (
                <li key={step.id}>{step.instruction}</li>
              ))}
            </ol>
          )}
        </div>
      </div>
      <div className={styles.reviews}>
        <SectionHeading
          eyebrow="Family table"
          title="Reviews"
          titleAs="h4"
          compact
          aside={`${recipe.reviews.length} ${recipe.reviews.length === 1 ? "review" : "reviews"}`}
        />
        {recipe.reviews.length > 0 && (
          <ul className={styles.reviewList}>
            {recipe.reviews.map((review) => (
              <li key={review.id}>
                <strong>{review.user_name}</strong>
                <span aria-label={`${review.rating} out of 5 stars`}>
                  {" "}
                  {"★".repeat(review.rating)}
                  {"☆".repeat(5 - review.rating)}
                </span>
                {review.comment && <span> — {review.comment}</span>}
              </li>
            ))}
          </ul>
        )}
        <Form formApi={reviewForm} className={styles.reviewForm}>
          <reviewForm.Field name="rating">
            {(field) => (
              <Field.Root>
                <Field.Label>Your rating</Field.Label>
                <OptionField
                  options={[5, 4, 3, 2, 1].map((value) => ({
                    value: String(value),
                    label: `${value} ${value === 1 ? "star" : "stars"}`,
                  }))}
                  value={field.state.value}
                  onValueChange={(value) => field.handleChange(value ?? "5")}
                  onBlur={field.handleBlur}
                />
              </Field.Root>
            )}
          </reviewForm.Field>
          <reviewForm.Field name="comment">
            {(field) => (
              <Field.Root>
                <Field.Label>Comment</Field.Label>
                <Field.Control
                  value={field.state.value}
                  onValueChange={field.handleChange}
                  onBlur={field.handleBlur}
                  placeholder="What did the family think?"
                />
              </Field.Root>
            )}
          </reviewForm.Field>
          <Button type="submit" disabled={reviewMutation.isPending}>
            {reviewMutation.isPending ? "Saving…" : existingReview ? "Update review" : "Add review"}
          </Button>
          {existingReview && (
            <Button
              type="button"
              variant="danger"
              onClick={() => removeReviewMutation.mutate()}
              disabled={removeReviewMutation.isPending}
            >
              Remove my review
            </Button>
          )}
        </Form>
        {(reviewMutation.error || removeReviewMutation.error) instanceof Error && (
          <FormError>{(reviewMutation.error ?? removeReviewMutation.error)?.message}</FormError>
        )}
      </div>
      {canEdit && (
        <details className={styles.recipeActions}>
          <summary>Recipe actions</summary>
          <div className={styles.cardActions}>
            <Button
              type="button"
              variant="secondary"
              aria-label={`Edit ${recipe.name}`}
              onClick={() => onEdit(recipe)}
            >
              Edit
            </Button>
            <Button
              type="button"
              variant="danger"
              aria-label={`Delete ${recipe.name}`}
              onClick={() => onDelete(recipe.id)}
            >
              Delete
            </Button>
          </div>{" "}
        </details>
      )}
    </article>
  );
}

export function RecipesPanel({ userID, view, recipeID }: RecipesPanelProps) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const session = useSession();
  const householdID = session.household?.id;
  const canCreate = session.catalog !== null && session.catalog !== undefined;
  const canPlan = householdID !== undefined;
  const recipesQuery = useQuery(recipesQueryOptions(householdID));
  const inventory = useQuery(inventoryQueryOptions(householdID));
  const units = useQuery(unitsQueryOptions);
  const products = useQuery(productsQueryOptions(true, householdID));
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [servings, setServings] = useState<number | null>(null);
  const [mealDate, setMealDate] = useState(() => householdToday(session.household?.timezone));
  const [includeOptional, setIncludeOptional] = useState(false);
  const [planning, setPlanning] = useState(false);
  const [groceries, setGroceries] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [step, setStep] = useState(0);
  const [cookingIngredients, setCookingIngredients] = useState(false);
  const recipe = recipesQuery.data?.recipes.find((item) => item.id === recipeID);
  const canEdit = recipe
    ? ["owner", "editor"].includes(
        session.catalogs.find((item) => item.id === recipe.catalog_id)?.role ?? "",
      )
    : canCreate;
  const remove = useMutation({
    mutationFn: (id: number) => removeRecipe({ data: { recipeID: id, householdId: householdID } }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["recipes"] }),
        queryClient.invalidateQueries({ queryKey: ["meal-plan"] }),
      ]);
      setDeleteConfirm(false);
      await navigate({ to: "/app/recipes", search: {} });
    },
  });
  const ready = inventory.isSuccess && units.isSuccess && products.isSuccess;
  const archivedProductIDs = new Set(
    (products.data?.products ?? [])
      .filter((product) => product.archived_at)
      .map((product) => product.id),
  );
  const stockQuantities = (inventory.data?.items ?? []).map((stockItem) => ({
    productId: stockItem.product_id,
    quantity: stockItem.quantity_value,
    unitCode: stockItem.unit_code,
    expirationDate: stockItem.expiration_date,
  }));
  const quantityUnits = (units.data?.units ?? []).map((unit) => ({
    ...unit,
    baseMultiplier: unit.base_multiplier,
  }));
  function availability(item: Recipe, amount = item.servings) {
    return ingredientAvailability(
      item.ingredients.map((ingredient) => ({
        productId: ingredient.product_id,
        productName: ingredient.product_name,
        quantity:
          ingredient.quantity_value === null
            ? null
            : (ingredient.quantity_value * amount) / item.servings,
        unitCode: ingredient.unit_code,
        optional: ingredient.optional,
        archived: archivedProductIDs.has(ingredient.product_id),
      })),
      stockQuantities,
      quantityUnits,
      mealDate,
      includeOptional,
    );
  }
  // Share the default-serving calculation between the filter and card summary.
  // This cache lasts one render, so stock, dates and optional ingredients stay current.
  const cardAvailability = new Map<number, ReturnType<typeof ingredientAvailability>>();
  function availabilityForCard(item: Recipe) {
    let rows = cardAvailability.get(item.id);
    if (!rows) {
      rows = availability(item);
      cardAvailability.set(item.id, rows);
    }
    return rows;
  }
  function summary(item: Recipe) {
    if (!canPlan) return "Select a household to check stock.";
    if (!ready)
      return inventory.isError || units.isError || products.isError
        ? "Availability unavailable"
        : "Checking ingredients…";
    const rows = availabilityForCard(item);
    const missing = rows.filter((row) => row.state === "need_more").length;
    const uncertain = rows.filter((row) => row.state === "possibly_at_home").length;
    const status = [
      missing > 0 && `${missing} ingredient${missing === 1 ? "" : "s"} missing`,
      uncertain > 0 && `${uncertain} to check`,
    ]
      .filter(Boolean)
      .join(" · ");
    return !rows.length ? "No required ingredients recorded" : status || "Ingredients at home";
  }
  if (recipesQuery.isPending) return <p>Loading recipes…</p>;
  if (recipesQuery.isError)
    return <FormError>Recipes could not be loaded. {recipesQuery.error.message}</FormError>;
  if ((view === "new" || (view === "edit" && recipe)) && canEdit)
    return (
      <RecipeEditor
        key={recipe?.id ?? "new"}
        initialRecipe={view === "edit" ? recipe : undefined}
        onDone={() =>
          void navigate({
            to: "/app/recipes",
            search: recipe ? { view: "detail", recipe: recipe.id } : {},
          })
        }
      />
    );
  if ((view === "new" || view === "edit") && !canEdit)
    return <p>You can view these recipes. Ask the owner for permission to edit.</p>;
  if (view && !recipe)
    return (
      <p>
        Recipe not found.{" "}
        <Link to="/app/recipes" search={{}}>
          Browse recipes
        </Link>
      </p>
    );
  if (recipe && (view === "detail" || view === "cook")) {
    const amount = servings ?? recipe.servings;
    const scaled = {
      ...recipe,
      servings: amount,
      ingredients: recipe.ingredients.map((item) => ({
        ...item,
        quantity_value:
          item.quantity_value === null
            ? null
            : roundQuantity((item.quantity_value * amount) / recipe.servings),
      })),
    };
    const rows = availability(recipe, amount);
    return (
      <div className={styles.workspace}>
        <Link to="/app/recipes" search={{}}>
          ← All recipes
        </Link>
        {view === "cook" ? (
          <section className={styles.cooking} aria-label="Cooking instructions">
            <h2>{recipe.name}</h2>
            <div className={styles.cardActions}>
              <Button variant="secondary" onClick={() => setCookingIngredients(false)}>
                Steps
              </Button>
              <Button variant="secondary" onClick={() => setCookingIngredients(true)}>
                Ingredients
              </Button>
            </div>
            {cookingIngredients ? (
              <ul>
                {scaled.ingredients.map((item) => (
                  <li key={item.id}>
                    {item.product_name} · {formatAmount(item.quantity_value, item.unit_code)}
                    {item.optional ? " · optional" : ""}
                    {item.note ? ` · ${item.note}` : ""}
                  </li>
                ))}
              </ul>
            ) : (
              <>
                <p>
                  Step {Math.min(step + 1, recipe.steps.length)} of {recipe.steps.length}
                </p>
                <progress
                  max={recipe.steps.length || 1}
                  value={Math.min(step + 1, recipe.steps.length)}
                />
                <p className={styles.instruction}>
                  {recipe.steps[step]?.instruction ?? "No steps recorded."}
                </p>
                <div className={styles.cardActions}>
                  <Button
                    variant="secondary"
                    disabled={step === 0}
                    onClick={() => setStep(step - 1)}
                  >
                    Previous step
                  </Button>
                  <Button
                    disabled={step >= recipe.steps.length - 1}
                    onClick={() => setStep(step + 1)}
                  >
                    Next step
                  </Button>
                </div>
              </>
            )}
            <p>Cooking does not change recorded stock.</p>
            <Link to="/app/recipes" search={{ view: "detail", recipe: recipe.id }}>
              Finish cooking
            </Link>
          </section>
        ) : (
          <>
            <header className={styles.recipeIntro}>
              <p>
                {recipe.ingredients.length} ingredients · Makes {recipe.servings} servings
              </p>
              <h2>{recipe.name}</h2>
              {recipe.description && <p>{recipe.description}</p>}
            </header>
            <div className={styles.cardActions}>
              <Button disabled={!canPlan} onClick={() => setPlanning(true)}>
                Plan this meal
              </Button>
              <Button
                disabled={!canPlan}
                variant="secondary"
                onClick={() => setGroceries(!groceries)}
              >
                Review what to buy
              </Button>
              <Link to="/app/recipes" search={{ view: "cook", recipe: recipe.id }}>
                Start cooking →
              </Link>
            </div>
            <div className={styles.coreFields}>
              <label>
                Servings
                <input
                  type="number"
                  min="0.01"
                  step="any"
                  value={amount}
                  onChange={(event) => {
                    const value = Number(event.target.value);
                    if (Number.isFinite(value) && value > 0) setServings(value);
                  }}
                />
              </label>
              <label>
                Meal date
                <input
                  type="date"
                  value={mealDate}
                  onChange={(event) => {
                    if (event.target.value) setMealDate(event.target.value);
                  }}
                />
              </label>
            </div>
            <label>
              <input
                type="checkbox"
                checked={includeOptional}
                onChange={(event) => setIncludeOptional(event.target.checked)}
              />{" "}
              Include optional ingredients in availability
            </label>
            {canPlan && (
              <section aria-label="Ingredient availability">
                <h3>What’s at home</h3>
                {!ready ? (
                  <>
                    <p>{summary(recipe)}</p>
                    <ul className={styles.evidence}>
                      {scaled.ingredients
                        .filter((ingredient) => includeOptional || !ingredient.optional)
                        .map((ingredient) => (
                          <li key={ingredient.id}>
                            <strong>{ingredient.product_name}</strong>
                            <p>
                              Need {formatAmount(ingredient.quantity_value, ingredient.unit_code)}
                            </p>
                            {ingredient.note && <p>{ingredient.note}</p>}
                          </li>
                        ))}
                    </ul>
                  </>
                ) : (
                  <ul className={styles.evidence}>
                    {rows.map((row) => (
                      <li key={row.key}>
                        <strong>{row.productName}</strong>
                        <span>
                          {row.state === "at_home"
                            ? "At home"
                            : row.state === "possibly_at_home"
                              ? "Possibly at home"
                              : "Need more"}
                        </span>
                        <p>
                          Need {formatAmount(row.required, row.unitCode)} ·{" "}
                          {row.stock.length
                            ? `at home ${row.stock.map((item) => `${formatAmount(item.quantity, item.unitCode)} (${item.expirationDate ? `expires ${item.expirationDate}` : "undated"})`).join(" + ")}`
                            : "Not recorded · amount to check"}
                          {row.shortfall !== null && row.shortfall > 0
                            ? ` · need ${formatAmount(row.shortfall, row.unitCode)} more`
                            : ""}
                        </p>
                        {row.excluded.length > 0 && (
                          <p>
                            Expired before this meal:{" "}
                            {row.excluded
                              .map((item) => formatAmount(item.quantity, item.unitCode))
                              .join(" + ")}
                            ; excluded.
                          </p>
                        )}
                        {row.archived && <p>Archived product · review before buying.</p>}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            )}
            {groceries && (
              <>
                <p>
                  This review uses meals saved in your plan for the selected dates. Plan this recipe
                  first to include its ingredients; changing servings here only scales this recipe
                  view until you save a planned meal.
                </p>
                <GroceryBuilder key={mealDate} initialFrom={mealDate} initialTo={mealDate} />
              </>
            )}
            <RecipeCard
              recipe={scaled}
              userID={userID}
              canEdit={canEdit}
              products={products.data?.products ?? []}
              onEdit={() =>
                void navigate({ to: "/app/recipes", search: { view: "edit", recipe: recipe.id } })
              }
              onDelete={() => {
                remove.reset();
                setDeleteConfirm(true);
              }}
            />
            <ConfirmationDialog
              open={deleteConfirm}
              onOpenChange={setDeleteConfirm}
              title={`Delete ${recipe.name}?`}
              description="Its ingredients, steps, reviews and all planned meals will be permanently removed."
              confirmLabel="Delete recipe permanently"
              cancelLabel="Cancel deletion"
              pendingLabel="Deleting…"
              pending={remove.isPending}
              error={remove.error?.message}
              onConfirm={() => remove.mutate(recipe.id)}
            />
            <PlanMealSheet
              open={planning}
              onOpenChange={setPlanning}
              recipe={recipe}
              initialDate={mealDate}
              initialServings={amount}
            />
          </>
        )}
      </div>
    );
  }
  const items = (recipesQuery.data?.recipes ?? []).filter(
    (item) =>
      item.name.toLowerCase().includes(search.toLowerCase()) &&
      (filter !== "home" ||
        (ready &&
          availabilityForCard(item).length > 0 &&
          availabilityForCard(item).every((row) => row.state === "at_home"))),
  );
  return (
    <div className={`${styles.workspace} ${createActionStyles.withAction}`}>
      {canCreate && (
        <div className={createActionStyles.row}>
          <Link
            className={getButtonClassName(
              "primary",
              `${styles.newRecipeButton} ${createActionStyles.action}`,
            )}
            to="/app/recipes"
            search={{ view: "new" }}
          >
            + New recipe
          </Link>
        </div>
      )}
      <div className={styles.browseToolbar}>
        <label className={styles.browseSearch}>
          <span aria-hidden="true">⌕</span>
          <span className={styles.visuallyHidden}>Search recipes</span>
          <input
            type="search"
            placeholder="Search recipes"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>
        <label className={styles.browseFilter}>
          <span className={styles.visuallyHidden}>Show recipes</span>
          <select value={filter} onChange={(event) => setFilter(event.target.value)}>
            <option value="all">All recipes</option>
            <option value="home">Ingredients at home</option>
          </select>
        </label>
      </div>
      {!items.length ? (
        <p>
          {search || filter !== "all"
            ? "No recipes match. Try another search or show all recipes."
            : "Your recipe collection starts here. Create your first recipe."}
        </p>
      ) : (
        <div className={styles.recipeGrid}>
          {items.map((item) => (
            <article className={styles.browseCard} key={item.id}>
              <p>
                {item.servings} servings · {item.ingredients.length} ingredients
              </p>
              <h2>
                <Link to="/app/recipes" search={{ view: "detail", recipe: item.id }}>
                  {item.name}
                </Link>
              </h2>
              {session.catalogs.find((collection) => collection.id === item.catalog_id)?.role !==
                "owner" && (
                <p>
                  Shared by{" "}
                  {collectionLabel(
                    session.catalogs.find((collection) => collection.id === item.catalog_id)
                      ?.name ?? "another household",
                  )}
                </p>
              )}
              {item.description && <p>{item.description}</p>}
              <p className={styles.availability}>{summary(item)}</p>
              <Link to="/app/recipes" search={{ view: "detail", recipe: item.id }}>
                Open recipe →
              </Link>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

function CreateIngredientProduct({
  products,
  catalogID,
  householdID,
  onSelect,
}: {
  products: Product[];
  catalogID?: number;
  householdID?: number;
  onSelect: (id: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const cache = useQueryClient();
  const create = useMutation({
    mutationFn: async (name: string) => {
      const normalized = name.trim().replace(/\s+/g, " ").toLowerCase();
      const existing = products.find((product) => product.normalized_name === normalized);
      if (existing) return existing;
      try {
        return await addProduct({
          data: { name, default_unit_code: null, catalogId: catalogID, householdId: householdID },
        });
      } catch (error) {
        const fresh = await getProducts({
          data: { includeArchived: true, catalogId: catalogID, householdId: householdID },
        });
        const duplicate = fresh.products.find((product) => product.normalized_name === normalized);
        if (duplicate) return duplicate;
        throw error;
      }
    },
    onSuccess: async (product) => {
      await cache.invalidateQueries({ queryKey: ["products"] });
      onSelect(product.id);
      setOpen(false);
      form.reset();
    },
  });
  const form = useForm({
    defaultValues: { name: "" },
    onSubmit: ({ value }) => {
      if (value.name.trim() && !create.isPending) create.mutate(value.name);
    },
  });
  return (
    <div>
      {!open ? (
        <Button type="button" variant="secondary" onClick={() => setOpen(true)}>
          + Create product
        </Button>
      ) : (
        <>
          <form.Field name="name">
            {(field) => (
              <Field.Root>
                <Field.Label>New product name</Field.Label>
                <Field.Control
                  value={field.state.value}
                  onValueChange={field.handleChange}
                  onBlur={field.handleBlur}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      event.stopPropagation();
                      void form.handleSubmit();
                    }
                  }}
                />
                <Button
                  type="button"
                  disabled={!field.state.value.trim() || create.isPending}
                  onClick={() => void form.handleSubmit()}
                >
                  Create and select
                </Button>
              </Field.Root>
            )}
          </form.Field>
          <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
            Cancel product
          </Button>
          {create.error && <FormError>{create.error.message}</FormError>}
        </>
      )}
    </div>
  );
}

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "@tanstack/react-form";
import { useState } from "react";
import { Button } from "../../components/ui/button";
import { Field } from "../../components/ui/field";
import { OptionField } from "../../components/ui/option-field";
import {
  addRecipe,
  editRecipe,
  getRecipes,
  removeRecipe,
  removeRecipeReview,
  saveRecipeReview,
} from "./server";
import { getProducts, getUnits } from "../products/server";
import type { Product } from "../products/service";
import type { Recipe, RecipeInput } from "./service";

type RecipesPanelProps = {
  memberID?: number;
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

export function RecipesPanel({ memberID }: RecipesPanelProps) {
  const queryClient = useQueryClient();
  const [editingRecipeID, setEditingRecipeID] = useState<number | null>(null);

  const recipesQuery = useQuery({
    queryKey: ["recipes"],
    queryFn: () => getRecipes(),
  });
  const productsQuery = useQuery({
    queryKey: ["products", true],
    queryFn: () => getProducts({ data: { includeArchived: true } }),
  });
  const unitsQuery = useQuery({
    queryKey: ["units"],
    queryFn: () => getUnits(),
  });
  const saveMutation = useMutation({
    mutationFn: (values: RecipeFormValues) =>
      editingRecipeID === null
        ? addRecipe({ data: recipeInput(values) })
        : editRecipe({
            data: {
              recipeID: editingRecipeID,
              ...recipeInput(values),
            },
          }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["recipes"] });
      resetForm();
    },
  });
  const form = useForm({
    defaultValues: emptyRecipeForm(),
    onSubmit: ({ value }) => saveMutation.mutateAsync(value),
  });
  const deleteMutation = useMutation({
    mutationFn: (recipeID: number) => removeRecipe({ data: { recipeID } }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["recipes"] });
      if (editingRecipeID !== null) {
        resetForm();
      }
    },
  });

  const products = productsQuery.data?.products ?? [];
  const units = unitsQuery.data?.units ?? [];
  const recipes = recipesQuery.data?.recipes ?? [];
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
  }

  function edit(item: Recipe) {
    setEditingRecipeID(item.id);
    form.reset(recipeFormValues(item));
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  return (
    <div className="recipe-workspace">
      <section className="recipe-editor" aria-labelledby="recipe-editor-heading">
        <div className="recipe-section-heading">
          <div>
            <p className="card-kicker">Build a family favourite</p>
            <h2 id="recipe-editor-heading">
              {editingRecipeID === null ? "New recipe" : "Edit recipe"}
            </h2>
          </div>
          <span className="recipe-editor__hint">Ingredients can have an unspecified amount.</span>
        </div>

        <form
          onSubmit={(event) => {
            event.preventDefault();
            void form.handleSubmit();
          }}
          noValidate
        >
          <div className="recipe-core-fields">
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
                <div className="recipe-builder-section">
                  <div className="recipe-section-heading recipe-section-heading--compact">
                    <div>
                      <p className="card-kicker">What goes in</p>
                      <h3>Ingredients</h3>
                    </div>
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => ingredientsField.pushValue(emptyIngredient())}
                    >
                      Add ingredient
                    </Button>
                  </div>
                  {ingredients.length === 0 ? (
                    <p className="recipe-builder-empty">
                      No ingredients yet. Add the first one above.
                    </p>
                  ) : (
                    <div className="recipe-ingredient-editor">
                      {ingredients.map((ingredient, index) => (
                        <div className="recipe-ingredient-row" key={ingredient.key}>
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
                              <Field.Root variant="inline" className="recipe-optional-field">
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
                              <Field.Root className="recipe-note-field">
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
                <div className="recipe-builder-section">
                  <div className="recipe-section-heading recipe-section-heading--compact">
                    <div>
                      <p className="card-kicker">How to make it</p>
                      <h3>Preparation steps</h3>
                    </div>
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => stepsField.pushValue("")}
                    >
                      Add step
                    </Button>
                  </div>
                  {steps.length === 0 ? (
                    <p className="recipe-builder-empty">
                      No steps yet. Add the first instruction above.
                    </p>
                  ) : (
                    <ol className="recipe-step-editor">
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

          {(saveMutation.error || deleteMutation.error) instanceof Error && (
            <p className="form-error recipe-error" role="alert">
              {(saveMutation.error ?? (deleteMutation.error as Error)).message}
            </p>
          )}
          <div className="recipe-form-actions">
            <Button type="submit" disabled={saveMutation.isPending}>
              {saveMutation.isPending
                ? "Saving…"
                : editingRecipeID === null
                  ? "Save recipe"
                  : "Save changes"}
            </Button>
            {editingRecipeID !== null && (
              <Button type="button" variant="secondary" onClick={resetForm}>
                Cancel
              </Button>
            )}
          </div>
        </form>
      </section>

      <section className="recipe-list-section" aria-labelledby="recipe-list-heading">
        <div className="recipe-section-heading">
          <div>
            <p className="card-kicker">Shared with your household</p>
            <h2 id="recipe-list-heading">Your recipes</h2>
          </div>
          <span className="recipe-count">
            {recipes.length} {recipes.length === 1 ? "recipe" : "recipes"}
          </span>
        </div>
        {recipesQuery.isLoading ? (
          <p className="recipe-builder-empty">Loading recipes…</p>
        ) : recipes.length === 0 ? (
          <p className="recipe-builder-empty">No recipes yet. Add the first one above.</p>
        ) : (
          <div className="recipe-list">
            {recipes.map((item) => (
              <RecipeCard
                key={item.id}
                recipe={item}
                memberID={memberID}
                products={products}
                onEdit={edit}
                onDelete={(recipeID) => deleteMutation.mutate(recipeID)}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

type RecipeCardProps = {
  recipe: Recipe;
  memberID?: number;
  products: Product[];
  onEdit: (recipe: Recipe) => void;
  onDelete: (recipeID: number) => void;
};

function RecipeCard({ recipe, memberID, products, onEdit, onDelete }: RecipeCardProps) {
  const queryClient = useQueryClient();
  const existingReview = recipe.reviews.find((review) => review.member_id === memberID);
  const reviewMutation = useMutation({
    mutationFn: (values: ReviewFormValues) =>
      saveRecipeReview({
        data: {
          recipeID: recipe.id,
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
    mutationFn: () => removeRecipeReview({ data: { recipeID: recipe.id } }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["recipes"] }),
  });

  return (
    <article className="recipe-card">
      <div className="recipe-card__header">
        <div>
          <h3>{recipe.name}</h3>
          <p className="recipe-card__servings">
            Makes {recipe.servings} {recipe.servings === 1 ? "serving" : "servings"}
          </p>
        </div>
        <div className="recipe-card__actions">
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
        </div>
      </div>
      {recipe.description && <p className="recipe-card__description">{recipe.description}</p>}
      <div className="recipe-card__details">
        <div>
          <p className="card-kicker">Ingredients</p>
          {recipe.ingredients.length === 0 ? (
            <p className="recipe-card__muted">No ingredients listed.</p>
          ) : (
            <ul className="recipe-card__ingredients">
              {recipe.ingredients.map((ingredient) => (
                <li key={ingredient.id}>
                  <span>{ingredient.product_name}</span>
                  <span className="recipe-card__quantity">
                    {ingredient.quantity_value === null
                      ? "amount unspecified"
                      : `${ingredient.quantity_value} ${ingredient.unit_code ?? ""}`.trim()}
                    {ingredient.optional && " · optional"}
                    {ingredient.note && ` · ${ingredient.note}`}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div>
          <p className="card-kicker">Steps</p>
          {recipe.steps.length === 0 ? (
            <p className="recipe-card__muted">No preparation steps listed.</p>
          ) : (
            <ol className="recipe-card__steps">
              {recipe.steps.map((step) => (
                <li key={step.id}>{step.instruction}</li>
              ))}
            </ol>
          )}
        </div>
      </div>
      <div className="recipe-reviews">
        <div className="recipe-section-heading recipe-section-heading--compact">
          <div>
            <p className="card-kicker">Family table</p>
            <h4>Reviews</h4>
          </div>
          <span className="recipe-count">
            {recipe.reviews.length} {recipe.reviews.length === 1 ? "review" : "reviews"}
          </span>
        </div>
        {recipe.reviews.length > 0 && (
          <ul className="recipe-review-list">
            {recipe.reviews.map((review) => (
              <li key={review.id}>
                <strong>{review.member_name}</strong>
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
        <form
          className="recipe-review-form"
          onSubmit={(event) => {
            event.preventDefault();
            void reviewForm.handleSubmit();
          }}
        >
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
        </form>
        {reviewMutation.error instanceof Error && (
          <p className="form-error recipe-error" role="alert">
            {reviewMutation.error.message}
          </p>
        )}
        {products.length === 0 && (
          <p className="recipe-card__muted">Add products first to build ingredients.</p>
        )}
      </div>
    </article>
  );
}

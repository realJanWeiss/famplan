import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useForm } from "@tanstack/react-form";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { Button } from "../../components/ui/button";
import { Field } from "../../components/ui/field";
import { Form } from "../../components/ui/form";
import { Panel } from "../../components/ui/panel";
import { SectionHeading } from "../../components/ui/section-heading";
import { FormError } from "../../components/ui/text";
import { getGroceryPreview, addGroceryShortfall } from "./grocery-server";
import type { GroceryPreview } from "./grocery-service";
import type { GroceryPreviewInput } from "./grocery-schema";
import styles from "./grocery-builder.module.css";

export function GroceryBuilder() {
  const queryClient = useQueryClient();
  const [preview, setPreview] = useState<GroceryPreview | null>(null);
  const [message, setMessage] = useState("");
  const previewMutation = useMutation({
    mutationFn: (data: GroceryPreviewInput) => getGroceryPreview({ data }),
    onSuccess: setPreview,
  });
  const applyMutation = useMutation({
    mutationFn: (data: GroceryPreview) => addGroceryShortfall({ data }),
    onSuccess: async (result) => {
      setPreview(null);
      setMessage(
        result.added_items
          ? `Added ${result.added_items} ${result.added_items === 1 ? "item" : "items"} to Grocery.`
          : "Grocery already covers these meals.",
      );
      await queryClient.invalidateQueries({ queryKey: ["shopping-lists"] });
    },
    onError: () => setPreview(null),
  });
  const form = useForm({
    defaultValues: {
      from_date: "",
      to_date: "",
      subtract_inventory: true,
      include_optional: false,
    },
    onSubmit: async ({ value }) => {
      setPreview(null);
      setMessage("");
      applyMutation.reset();
      await previewMutation.mutateAsync(value);
    },
  });
  const busy = previewMutation.isPending || applyMutation.isPending;
  const error = previewMutation.error ?? applyMutation.error;
  const additions = preview?.rows.filter((row) => row.to_add > 0).length ?? 0;

  return (
    <Panel variant="solid" className={styles.builder} aria-labelledby="grocery-builder-heading">
      <SectionHeading
        eyebrow="From meals to shopping"
        title="Build grocery list"
        titleId="grocery-builder-heading"
      />
      <p className={styles.description}>
        Choose up to 31 days. Review scaled ingredients and add what is missing from Grocery.
      </p>
      <Form
        formApi={form}
        className={styles.form}
        onChange={() => {
          setPreview(null);
          setMessage("");
        }}
      >
        <form.Field name="from_date">
          {(field) => (
            <Field.Root>
              <Field.Label>From date</Field.Label>
              <Field.Control
                type="date"
                required
                value={field.state.value}
                disabled={busy}
                onValueChange={field.handleChange}
                onBlur={field.handleBlur}
              />
            </Field.Root>
          )}
        </form.Field>
        <form.Field name="to_date">
          {(field) => (
            <Field.Root>
              <Field.Label>To date</Field.Label>
              <Field.Control
                type="date"
                required
                value={field.state.value}
                disabled={busy}
                onValueChange={field.handleChange}
                onBlur={field.handleBlur}
              />
            </Field.Root>
          )}
        </form.Field>
        <div className={styles.options}>
          <form.Field name="subtract_inventory">
            {(field) => (
              <label>
                <input
                  type="checkbox"
                  checked={field.state.value}
                  disabled={busy}
                  onChange={(event) => field.handleChange(event.target.checked)}
                />{" "}
                Subtract inventory
              </label>
            )}
          </form.Field>
          <form.Field name="include_optional">
            {(field) => (
              <label>
                <input
                  type="checkbox"
                  checked={field.state.value}
                  disabled={busy}
                  onChange={(event) => field.handleChange(event.target.checked)}
                />{" "}
                Include optional ingredients
              </label>
            )}
          </form.Field>
        </div>
        <Button type="submit" disabled={busy}>
          {previewMutation.isPending ? "Calculating…" : "Preview grocery list"}
        </Button>
      </Form>
      {error instanceof Error && <FormError>{error.message}</FormError>}
      {message && (
        <output>
          {message} <Link to="/app/shopping">Open Grocery →</Link>
        </output>
      )}
      {preview && (
        <div className={styles.preview}>
          <h3>
            {preview.meal_count} {preview.meal_count === 1 ? "planned meal" : "planned meals"} ·{" "}
            {preview.from_date} – {preview.to_date}
          </h3>
          <p className={styles.description}>
            Already on Grocery counts unchecked items. Inventory must last through the end date.
            Existing items are kept.
          </p>
          {preview.rows.length > 0 ? (
            <div className={styles.tableScroll}>
              <table>
                <caption className={styles.caption}>Grocery preview</caption>
                <thead>
                  <tr>
                    <th scope="col">Ingredient</th>
                    <th scope="col">Needed</th>
                    <th scope="col">At home</th>
                    <th scope="col">On Grocery</th>
                    <th scope="col">To add</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.rows.map((row) => (
                    <tr key={`${row.product_id}:${row.unit_code}`}>
                      <th scope="row">
                        {row.product_name} <span>({row.unit_code})</span>
                      </th>
                      <td>{row.required}</td>
                      <td>{row.inventory}</td>
                      <td>{row.on_list}</td>
                      <td>
                        <strong>{row.to_add}</strong>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p>
              {preview.meal_count
                ? "No ingredients with quantities to add."
                : "No meals planned in this date range."}
            </p>
          )}
          {preview.warnings.length > 0 && (
            <div className={styles.warnings}>
              <h4>Needs your review</h4>
              <ul>
                {preview.warnings.map((warning) => (
                  <li key={warning}>{warning}</li>
                ))}
              </ul>
              <Link to="/app/shopping">Add other ingredients manually →</Link>
            </div>
          )}
          {preview.rows.length > 0 && additions === 0 && (
            <p>Inventory and Grocery already cover these ingredients.</p>
          )}
          <div className={styles.actions}>
            <Button
              type="button"
              disabled={busy || additions === 0}
              onClick={() => applyMutation.mutate(preview)}
            >
              {applyMutation.isPending ? "Adding…" : "Add shortfall to Grocery"}
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={busy}
              onClick={() => setPreview(null)}
            >
              Dismiss preview
            </Button>
          </div>
        </div>
      )}
    </Panel>
  );
}

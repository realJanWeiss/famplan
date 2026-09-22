import { Field } from "../../components/ui/field";
import { OptionField } from "../../components/ui/option-field";
import { useForm, useSelector } from "@tanstack/react-form";
import { Form } from "../../components/ui/form";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { Button } from "../../components/ui/button";
import { FormError } from "../../components/ui/text";
import { getGroceryPreview, addGroceryShortfall } from "./grocery-server";
import type { GroceryPreview } from "./grocery-service";
import type { GroceryDecision, GroceryPreviewInput } from "./grocery-schema";
import { unitsQueryOptions } from "../products/queries";
import { formatAmount } from "../products/format-unit";
import { useSession } from "../auth/use-session";
import { householdToday, addDays } from "../../lib/dates";
import styles from "./grocery-builder.module.css";

export function GroceryBuilder({
  initialFrom,
  initialTo,
}: { initialFrom?: string; initialTo?: string } = {}) {
  const cache = useQueryClient();
  const session = useSession();
  const today = householdToday(session.household?.timezone);
  const [preview, setPreview] = useState<GroceryPreview | null>(null);
  const [message, setMessage] = useState("");
  const units = useQuery(unitsQueryOptions);
  const build = useMutation({
    mutationFn: (data: GroceryPreviewInput) => getGroceryPreview({ data }),
    onSuccess: (data) => {
      setPreview(data);
      reviewForm.reset();
    },
  });
  const apply = useMutation({
    mutationFn: (decisions: Record<string, GroceryDecision>) =>
      addGroceryShortfall({ data: { ...preview!, decisions: Object.values(decisions) } }),
    onSuccess: async (result) => {
      setPreview(null);
      setMessage(
        result.added_items
          ? `Added ${result.added_items} ${result.added_items === 1 ? "item" : "items"} to Grocery.`
          : result.already_applied
            ? "This reviewed batch was already added."
            : "No additions needed.",
      );
      await cache.invalidateQueries({ queryKey: ["shopping-lists"] });
    },
    onError: () => {
      setPreview(null);
      reviewForm.reset();
    },
  });
  const busy = build.isPending || apply.isPending;
  const form = useForm({
    defaultValues: {
      from: initialFrom ?? today,
      to: initialTo ?? addDays(today, 6),
      subtract: true,
      optional: false,
    },
    listeners: { onChange: invalidate },
    onSubmit: ({ value }) => {
      if (busy) return;
      invalidate();
      apply.reset();
      build.mutate({
        from_date: value.from,
        to_date: value.to,
        subtract_inventory: value.subtract,
        include_optional: value.optional,
      });
    },
  });
  const reviewForm = useForm({
    defaultValues: { decisions: {} as Record<string, GroceryDecision> },
    onSubmit: ({ value }) => {
      if (
        busy ||
        !preview?.rows.length ||
        preview.rows.some((row) => row.needs_review && !value.decisions[row.row_key])
      )
        return;
      if (
        Object.values(value.decisions).some(
          (choice) => choice.action === "manual" && (!(choice.quantity > 0) || !choice.unit_code),
        )
      )
        return;
      apply.mutate(value.decisions);
    },
  });
  const decisions = useSelector(reviewForm.store, (state) => state.values.decisions);
  function invalidate() {
    setPreview(null);
    reviewForm.reset();
    setMessage("");
  }
  function decide(decision: GroceryDecision) {
    reviewForm.setFieldValue("decisions", (current) => ({
      ...current,
      [decision.row_key]: decision,
    }));
  }
  const unresolved = preview?.rows.some((row) => row.needs_review && !decisions[row.row_key]);
  return (
    <section className={styles.builder} aria-label="Build grocery list">
      <h2>Review what to buy</h2>
      <p>Choose up to 31 days of planned meals. Check uncertain amounts before adding groceries.</p>
      <Form formApi={form} className={styles.form}>
        <form.Field name="from">
          {(field) => (
            <Field.Root>
              <Field.Label>From date</Field.Label>
              <Field.Control
                type="date"
                required
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(event) => field.handleChange(event.target.value)}
                disabled={busy}
              />
            </Field.Root>
          )}
        </form.Field>
        <form.Field name="to">
          {(field) => (
            <Field.Root>
              <Field.Label>To date</Field.Label>
              <Field.Control
                type="date"
                required
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(event) => field.handleChange(event.target.value)}
                disabled={busy}
              />
            </Field.Root>
          )}
        </form.Field>
        <form.Field name="subtract">
          {(field) => (
            <label>
              <input
                type="checkbox"
                checked={field.state.value}
                onBlur={field.handleBlur}
                onChange={(event) => field.handleChange(event.target.checked)}
                disabled={busy}
              />{" "}
              Subtract inventory
            </label>
          )}
        </form.Field>
        <form.Field name="optional">
          {(field) => (
            <label>
              <input
                type="checkbox"
                checked={field.state.value}
                onBlur={field.handleBlur}
                onChange={(event) => field.handleChange(event.target.checked)}
                disabled={busy}
              />{" "}
              Include optional ingredients
            </label>
          )}
        </form.Field>
        <Button type="submit" disabled={busy}>
          {build.isPending ? "Calculating…" : "Preview grocery list"}
        </Button>
      </Form>
      {(build.error || apply.error) && (
        <FormError>{(build.error ?? apply.error)?.message}</FormError>
      )}
      {message && (
        <output>
          {message} <Link to="/app/shopping">Open Grocery →</Link>
        </output>
      )}
      {preview && (
        <Form formApi={reviewForm} className={styles.preview}>
          <reviewForm.Field name="decisions">
            {(field) => (
              <div onBlur={field.handleBlur}>
                <h3>
                  {preview.meal_count} planned meals · {preview.from_date} – {preview.to_date}
                </h3>
                <p>
                  Only undated stock or stock lasting through {preview.to_date} counts. Unchecked
                  Grocery items are shown separately. Meals do not reserve stock.
                </p>
                {!preview.rows.length && <p>No ingredients to review for these dates.</p>}
                {preview.rows.map((row) => {
                  const choice = decisions[row.row_key];
                  return (
                    <article key={row.row_key} className={styles.reviewRow}>
                      <h4>
                        {row.product_name} {row.needs_review && <span>· Needs your review</span>}
                      </h4>
                      <dl>
                        <div>
                          <dt>Recipe needs</dt>
                          <dd>{formatAmount(row.required, row.unit_code)}</dd>
                        </div>
                        <div>
                          <dt>Comparable at home</dt>
                          <dd>{formatAmount(row.inventory, row.unit_code)}</dd>
                        </div>
                        <div>
                          <dt>Recorded stock</dt>
                          <dd>
                            {row.recorded_stock
                              .map(
                                (item) =>
                                  `${formatAmount(item.quantity, item.unit_code)} (${item.expiration_date ?? "undated"})`,
                              )
                              .join(" + ") || "Not recorded"}
                          </dd>
                        </div>
                        <div>
                          <dt>Already on Grocery</dt>
                          <dd>
                            {formatAmount(row.on_list, row.unit_code)}
                            {row.incompatible_shopping
                              .map(
                                (item) =>
                                  ` + ${formatAmount(item.quantity, item.unit_code)} (not comparable)`,
                              )
                              .join("")}
                          </dd>
                        </div>
                      </dl>
                      {row.needs_review ? (
                        <fieldset>
                          <legend>What should go on Grocery?</legend>
                          <label>
                            <input
                              type="radio"
                              name={row.row_key}
                              checked={choice?.action === "skip"}
                              onChange={() => decide({ row_key: row.row_key, action: "skip" })}
                            />{" "}
                            Keep this off the list
                          </label>
                          <label>
                            <input
                              type="radio"
                              name={row.row_key}
                              checked={choice?.action === "buy_required"}
                              disabled={row.required === null || row.archived}
                              onChange={() =>
                                decide({ row_key: row.row_key, action: "buy_required" })
                              }
                            />{" "}
                            Buy the recipe amount less comparable coverage:{" "}
                            {formatAmount(row.to_add, row.unit_code)}
                          </label>
                          <label>
                            <input
                              type="radio"
                              name={row.row_key}
                              checked={choice?.action === "manual"}
                              disabled={row.archived}
                              onChange={() =>
                                decide({
                                  row_key: row.row_key,
                                  action: "manual",
                                  quantity: 0,
                                  unit_code: row.unit_code ?? "",
                                })
                              }
                            />{" "}
                            Enter what to buy
                          </label>
                          {choice?.action === "manual" && (
                            <div className={styles.manual}>
                              <Field.Root>
                                <Field.Label>Quantity to buy</Field.Label>
                                <Field.Control
                                  aria-label={`Quantity to buy ${row.product_name}`}
                                  type="number"
                                  min="0.000001"
                                  required
                                  step="any"
                                  value={choice.quantity || ""}
                                  onChange={(event) =>
                                    decide({ ...choice, quantity: Number(event.target.value) })
                                  }
                                />
                              </Field.Root>
                              <Field.Root>
                                <Field.Label>Purchase unit</Field.Label>
                                <OptionField
                                  aria-label={`Purchase unit ${row.product_name}`}
                                  value={choice.unit_code || null}
                                  onValueChange={(value) =>
                                    decide({ ...choice, unit_code: value ?? "" })
                                  }
                                  options={
                                    units.data?.units.map((unit) => ({
                                      value: unit.code,
                                      label: `${unit.name} (${unit.symbol})`,
                                    })) ?? []
                                  }
                                  placeholder="Choose unit"
                                  required
                                />
                              </Field.Root>
                            </div>
                          )}
                        </fieldset>
                      ) : (
                        <p>
                          <strong>
                            {row.to_add > 0
                              ? `Add ${formatAmount(row.to_add, row.unit_code)}`
                              : "Covered by comparable stock and Grocery"}
                          </strong>
                        </p>
                      )}
                    </article>
                  );
                })}
                {preview.warnings.length > 0 && (
                  <ul className={styles.warnings}>
                    {preview.warnings.map((warning) => (
                      <li key={warning}>{warning}</li>
                    ))}
                  </ul>
                )}
                <div className={styles.actions}>
                  <Button
                    disabled={
                      busy ||
                      Boolean(unresolved) ||
                      preview.rows.length === 0 ||
                      Object.values(decisions).some(
                        (choice) =>
                          choice.action === "manual" &&
                          (!(choice.quantity > 0) || !choice.unit_code),
                      )
                    }
                    type="submit"
                  >
                    {apply.isPending ? "Adding…" : "Add reviewed items to Grocery"}
                  </Button>
                  <Button type="button" variant="secondary" disabled={busy} onClick={invalidate}>
                    Dismiss preview
                  </Button>
                </div>
                {unresolved && <p>Choose an action for every ingredient that needs review.</p>}
              </div>
            )}
          </reviewForm.Field>
        </Form>
      )}
    </section>
  );
}

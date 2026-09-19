import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { Button } from "../../components/ui/button";
import { FormError } from "../../components/ui/text";
import { getGroceryPreview, addGroceryShortfall } from "./grocery-server";
import type { GroceryPreview } from "./grocery-service";
import type { GroceryDecision, GroceryPreviewInput } from "./grocery-schema";
import { unitsQueryOptions } from "../products/queries";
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
  const [from, setFrom] = useState(initialFrom ?? today);
  const [to, setTo] = useState(initialTo ?? addDays(today, 6));
  const [subtract, setSubtract] = useState(true);
  const [optional, setOptional] = useState(false);
  const [preview, setPreview] = useState<GroceryPreview | null>(null);
  const [decisions, setDecisions] = useState<Record<string, GroceryDecision>>({});
  const [message, setMessage] = useState("");
  const units = useQuery(unitsQueryOptions);
  const build = useMutation({
    mutationFn: (data: GroceryPreviewInput) => getGroceryPreview({ data }),
    onSuccess: (data) => {
      setPreview(data);
      setDecisions({});
    },
  });
  const apply = useMutation({
    mutationFn: () =>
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
      setDecisions({});
    },
  });
  const busy = build.isPending || apply.isPending;
  function invalidate() {
    setPreview(null);
    setDecisions({});
    setMessage("");
  }
  function decide(decision: GroceryDecision) {
    setDecisions((current) => ({ ...current, [decision.row_key]: decision }));
  }
  const unresolved = preview?.rows.some((row) => row.needs_review && !decisions[row.row_key]);
  return (
    <section className={styles.builder} aria-label="Build grocery list">
      <h2>Review what to buy</h2>
      <p>Choose up to 31 days of planned meals. Check uncertain amounts before adding groceries.</p>
      <form
        className={styles.form}
        onChange={invalidate}
        onSubmit={(event) => {
          event.preventDefault();
          invalidate();
          apply.reset();
          build.mutate({
            from_date: from,
            to_date: to,
            subtract_inventory: subtract,
            include_optional: optional,
          });
        }}
      >
        <label>
          From date
          <input
            type="date"
            required
            value={from}
            onChange={(event) => setFrom(event.target.value)}
            disabled={busy}
          />
        </label>
        <label>
          To date
          <input
            type="date"
            required
            value={to}
            onChange={(event) => setTo(event.target.value)}
            disabled={busy}
          />
        </label>
        <label>
          <input
            type="checkbox"
            checked={subtract}
            onChange={(event) => setSubtract(event.target.checked)}
            disabled={busy}
          />{" "}
          Subtract inventory
        </label>
        <label>
          <input
            type="checkbox"
            checked={optional}
            onChange={(event) => setOptional(event.target.checked)}
            disabled={busy}
          />{" "}
          Include optional ingredients
        </label>
        <Button type="submit" disabled={busy}>
          {build.isPending ? "Calculating…" : "Preview grocery list"}
        </Button>
      </form>
      {(build.error || apply.error) && (
        <FormError>{(build.error ?? apply.error)?.message}</FormError>
      )}
      {message && (
        <output>
          {message} <Link to="/app/shopping">Open Grocery →</Link>
        </output>
      )}
      {preview && (
        <div className={styles.preview}>
          <h3>
            {preview.meal_count} planned meals · {preview.from_date} – {preview.to_date}
          </h3>
          <p>
            Only undated stock or stock lasting through {preview.to_date} counts. Unchecked Grocery
            items are shown separately. Meals do not reserve stock.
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
                    <dd>
                      {row.required ?? "Amount to check"} {row.unit_code}
                    </dd>
                  </div>
                  <div>
                    <dt>Comparable at home</dt>
                    <dd>
                      {row.inventory} {row.unit_code}
                    </dd>
                  </div>
                  <div>
                    <dt>Recorded stock</dt>
                    <dd>
                      {row.recorded_stock
                        .map(
                          (item) =>
                            `${item.quantity} ${item.unit_code} (${item.expiration_date ?? "undated"})`,
                        )
                        .join(" + ") || "Not recorded"}
                    </dd>
                  </div>
                  <div>
                    <dt>Already on Grocery</dt>
                    <dd>
                      {row.on_list} {row.unit_code}
                      {row.incompatible_shopping
                        .map((item) => ` + ${item.quantity} ${item.unit_code} (not comparable)`)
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
                        onChange={() => decide({ row_key: row.row_key, action: "buy_required" })}
                      />{" "}
                      Buy the recipe amount less comparable coverage: {row.to_add} {row.unit_code}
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
                        <label>
                          Quantity to buy
                          <input
                            aria-label={`Quantity to buy ${row.product_name}`}
                            type="number"
                            min="0.000001"
                            step="any"
                            value={choice.quantity || ""}
                            onChange={(event) =>
                              decide({ ...choice, quantity: Number(event.target.value) })
                            }
                          />
                        </label>
                        <label>
                          Purchase unit
                          <select
                            aria-label={`Purchase unit ${row.product_name}`}
                            value={choice.unit_code}
                            onChange={(event) =>
                              decide({ ...choice, unit_code: event.target.value })
                            }
                          >
                            <option value="">Choose unit</option>
                            {units.data?.units.map((unit) => (
                              <option key={unit.code} value={unit.code}>
                                {unit.name} ({unit.symbol})
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>
                    )}
                  </fieldset>
                ) : (
                  <p>
                    <strong>
                      {row.to_add > 0
                        ? `Add ${row.to_add} ${row.unit_code}`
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
                    choice.action === "manual" && (!(choice.quantity > 0) || !choice.unit_code),
                )
              }
              onClick={() => apply.mutate()}
            >
              {apply.isPending ? "Adding…" : "Add reviewed items to Grocery"}
            </Button>
            <Button variant="secondary" disabled={busy} onClick={invalidate}>
              Dismiss preview
            </Button>
          </div>
          {unresolved && <p>Choose an action for every ingredient that needs review.</p>}
        </div>
      )}
    </section>
  );
}

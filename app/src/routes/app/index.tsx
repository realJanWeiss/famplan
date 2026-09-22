import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PageHeader } from "../../components/layout/app-shell";
import { Button } from "../../components/ui/button";
import { Icon } from "../../components/ui/icon";
import { useSession } from "../../features/auth/use-session";
import { mealPlanQueryOptions } from "../../features/meal-plan/queries";
import { inventoryQueryOptions } from "../../features/inventory/queries";
import { formatAmount } from "../../features/products/format-unit";
import { shoppingListsQueryOptions } from "../../features/shopping/queries";
import { todosQueryOptions } from "../../features/todos/queries";
import { setTodoStatus } from "../../features/todos/server";
import { addDays, formatDay, householdToday } from "../../lib/dates";
import styles from "./index.module.css";

export const Route = createFileRoute("/app/")({ component: TodayRoute });

function TodayRoute() {
  const session = useSession();
  const queryClient = useQueryClient();
  const household = session.household;
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);
  const today = householdToday(household?.timezone ?? "UTC", now);
  const meals = useQuery(mealPlanQueryOptions(household?.id));
  const stock = useQuery(inventoryQueryOptions(household?.id));
  const tasks = useQuery(todosQueryOptions(household?.id, "all", "open"));
  const lists = useQuery(shoppingListsQueryOptions(household?.id));
  const complete = useMutation({
    mutationFn: (todoID: number) => setTodoStatus({ data: { todoID, status: "completed" } }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["todos"] }),
        queryClient.invalidateQueries({ queryKey: ["todo-recurrences"] }),
      ]);
    },
  });
  const todayMeals = meals.data?.items.filter((meal) => meal.planned_date === today) ?? [];
  const expiringStock =
    stock.data?.items
      .filter(
        (item) =>
          item.quantity_value > 0 &&
          item.expiration_date &&
          item.expiration_date <= addDays(today, 3),
      )
      .slice(0, 4) ?? [];
  const dueTasks =
    tasks.data?.todos
      .filter(
        (task) =>
          (!task.assignee_member_id || task.assignee_member_id === session.membership?.id) &&
          (!task.due_date || task.due_date <= today),
      )
      .slice(0, 5) ?? [];
  const grocery = lists.data?.lists.find((list) => list.system_key === "grocery");
  const left = grocery?.items.filter((item) => !item.checked_at).length ?? 0;

  return (
    <>
      <PageHeader
        eyebrow={household?.name ?? "Your household"}
        title="Today"
        description={`${formatDay(today)} · Hello, ${session.user?.display_name.split(" ")[0] ?? "there"}.`}
      />
      <div className={styles.dayGrid}>
        <section className={styles.meals} aria-labelledby="today-meals">
          <div className={styles.sectionHeading}>
            <div>
              <p className={styles.eyebrow}>Make time for a meal</p>
              <h2 id="today-meals">On the menu</h2>
            </div>
            <Link to="/app/meal-plan">
              This week <span aria-hidden="true">→</span>
            </Link>
          </div>
          {meals.isError ? (
            <p role="alert">
              Meals could not be loaded.{" "}
              <Button variant="secondary" onClick={() => void meals.refetch()}>
                Try again
              </Button>
            </p>
          ) : meals.isPending ? (
            <output>Loading today’s meals…</output>
          ) : (
            <div className={styles.mealList}>
              {(["breakfast", "lunch", "dinner"] as const).map((slot) => {
                const meal = todayMeals.find((item) => item.meal_slot === slot);
                return (
                  <div className={styles.meal} key={slot}>
                    <span className={styles.slot}>{slot}</span>
                    {meal ? (
                      <Link
                        className={styles.mealLink}
                        to="/app/recipes"
                        search={{ view: "detail", recipe: meal.recipe_id }}
                      >
                        <strong>{meal.recipe_name}</strong>
                        <span>
                          {meal.servings} servings{meal.note ? ` · ${meal.note}` : ""}
                        </span>
                        <Icon name="arrow" />
                      </Link>
                    ) : (
                      <Link
                        className={styles.emptyMeal}
                        to="/app/meal-plan"
                        search={{ date: today, slot }}
                      >
                        <Icon name="plus" /> Plan {slot}
                      </Link>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
        <section className={styles.tasks} aria-labelledby="today-tasks">
          <div className={styles.sectionHeading}>
            <h2 id="today-tasks">A few things to do</h2>
            <Link to="/app/todos">All tasks →</Link>
          </div>
          {tasks.isError ? (
            <p role="alert">
              Tasks could not be loaded.{" "}
              <Button variant="secondary" onClick={() => void tasks.refetch()}>
                Try again
              </Button>
            </p>
          ) : tasks.isPending ? (
            <output>Loading tasks…</output>
          ) : dueTasks.length === 0 ? (
            <p className={styles.quiet}>
              No open tasks due for you or the household. Enjoy the breathing room.
            </p>
          ) : (
            <ul className={styles.taskList}>
              {dueTasks.map((task) => (
                <li key={task.id}>
                  <Button
                    className={styles.checkButton}
                    variant="secondary"
                    aria-label={`Complete ${task.title}`}
                    disabled={complete.isPending}
                    onClick={() => complete.mutate(task.id)}
                  >
                    <span className={styles.checkCircle} />
                  </Button>
                  <Link to="/app/todos" search={{ task: task.id }}>
                    <strong>{task.title}</strong>
                    <span>
                      {task.due_date
                        ? task.due_date < today
                          ? `Overdue · ${formatDay(task.due_date, { month: "short", day: "numeric" })}`
                          : "Due today"
                        : "When you have a moment"}{" "}
                      · {task.assignee_name ?? "Anyone"}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {complete.isError && <p role="alert">Could not complete the task. Please try again.</p>}
          <Link className={styles.addTask} to="/app/todos" search={{ create: true }}>
            <Icon name="plus" /> Add a task
          </Link>
        </section>
        <section className={styles.stock} aria-labelledby="today-stock">
          <div className={styles.sectionHeading}>
            <div>
              <p className={styles.eyebrow}>A nudge from your kitchen</p>
              <h2 id="today-stock">Use first</h2>
            </div>
            <Link to="/app/inventory">At home →</Link>
          </div>
          {stock.isError ? (
            <p role="alert">
              Stock could not be loaded.{" "}
              <Button variant="secondary" onClick={() => void stock.refetch()}>
                Try again
              </Button>
            </p>
          ) : stock.isPending ? (
            <output>Checking recorded dates…</output>
          ) : expiringStock.length === 0 ? (
            <p className={styles.quiet}>
              Nothing recorded is due within three days. Undated items are still worth checking.
            </p>
          ) : (
            <ul className={styles.stockList}>
              {expiringStock.map((item) => (
                <li key={item.id}>
                  <Link to="/app/inventory" search={{ item: item.id }}>
                    <span>
                      <strong>{item.product_name}</strong>
                      <small>
                        {item.expiration_date! < today
                          ? "Past recorded date"
                          : item.expiration_date === today
                            ? "Dated today"
                            : `Dated ${formatDay(item.expiration_date!, { month: "short", day: "numeric" })}`}
                      </small>
                    </span>
                    <b>{formatAmount(item.quantity_value, item.unit_symbol)}</b>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
        <Link className={styles.shop} to="/app/shopping">
          <span className={styles.shopIcon}>
            <Icon name="shop" width="28" height="28" />
          </span>
          <span>
            <strong>Ready for the next shop?</strong>
            <span>
              {lists.isError
                ? "Open Shop to reload your list"
                : lists.isPending
                  ? "Checking your list…"
                  : left
                    ? `${left} ${left === 1 ? "item" : "items"} left on Grocery`
                    : "Your shared grocery list is ready"}
            </span>
          </span>
          <Icon name="arrow" />
        </Link>
      </div>
    </>
  );
}

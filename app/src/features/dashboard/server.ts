import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getAppContext } from "../../server/context";
import { countGroceryItems, listDueTasks, listExpiringStock } from "./service";

const dayInput = z.object({ date: z.iso.date() });
export const getExpiringStock = createServerFn({ method: "GET" })
  .validator(dayInput)
  .handler(async ({ data }) => listExpiringStock(await getAppContext(), data.date));
export const getDueTasks = createServerFn({ method: "GET" })
  .validator(dayInput)
  .handler(async ({ data }) => listDueTasks(await getAppContext(), data.date));
export const getGroceryCount = createServerFn({ method: "GET" }).handler(async () =>
  countGroceryItems(await getAppContext()),
);

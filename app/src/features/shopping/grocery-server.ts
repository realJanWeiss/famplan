import { createServerFn } from "@tanstack/react-start";
import { getAppContext } from "../../server/context";
import { groceryApplyInputSchema, groceryPreviewInputSchema } from "./grocery-schema";
import { applyGroceries, previewGroceries } from "./grocery-service";

export const getGroceryPreview = createServerFn({ method: "GET" })
  .validator(groceryPreviewInputSchema)
  .handler(async ({ data }) => previewGroceries(await getAppContext(), data));

export const addGroceryShortfall = createServerFn({ method: "POST" })
  .validator(groceryApplyInputSchema)
  .handler(async ({ data }) => applyGroceries(await getAppContext(), data));

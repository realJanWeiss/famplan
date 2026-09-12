import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { AppError, getAppContext, publicMe } from "../../server/context";
import { createApiKey, listApiKeys, revokeApiKey } from "./service";

export const getMe = createServerFn({ method: "GET" }).handler(async () => {
  setResponseHeader("Cache-Control", "private, no-store");
  try {
    const context = await getAppContext();
    return publicMe(context.identity);
  } catch (error) {
    if (error instanceof AppError && error.code === "UNAUTHORIZED") {
      return null;
    }
    throw error;
  }
});

export const getApiKeys = createServerFn({ method: "GET" }).handler(async () => {
  return listApiKeys(await getAppContext());
});

export const addApiKey = createServerFn({ method: "POST" })
  .validator(z.object({ name: z.string().trim().min(1).max(100) }))
  .handler(async ({ data }) => createApiKey(await getAppContext(), data));

export const removeApiKey = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.string().trim().min(1).max(128) }))
  .handler(async ({ data }) => revokeApiKey(await getAppContext(), data.id));

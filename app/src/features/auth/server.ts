import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getAppContext, publicMe } from "../../server/context";
import { createApiKey, listApiKeys, revokeApiKey } from "./service";

export const getMe = createServerFn({ method: "GET" }).handler(async () => {
  const context = await getAppContext();
  return publicMe(context.identity);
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

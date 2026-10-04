import type { MeResponse } from "./types";
import {
  userCatalogs,
  selectCatalogContext,
  householdSelectedCatalog,
} from "../../server/catalog-context";
import {
  createCatalog,
  addCatalogMember,
  attachCatalog,
  listCatalogMembers,
  removeCatalogMember,
  shareWithHousehold,
  listHouseholdSharing,
  setHouseholdDefault,
} from "./catalog-service";
import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import {
  AppError,
  getAuthContext,
  getSessionContext,
  selectHouseholdContext,
  publicMe,
} from "../../server/context";
import { createApiKey, createHousehold, listApiKeys, revokeApiKey } from "./service";

export const getMe = createServerFn({ method: "GET" }).handler(
  async (): Promise<MeResponse | null> => {
    setResponseHeader("Cache-Control", "private, no-store");
    try {
      const context = await getSessionContext();
      const catalogs = await userCatalogs(context);
      const linked = catalogs.filter((item) =>
        item.household_ids.includes(context.identity.membership?.householdId ?? -1),
      );
      const editable = linked.filter((item) => ["owner", "editor"].includes(item.role));
      const catalog =
        editable.find((item) =>
          item.default_household_ids?.includes(context.identity.membership?.householdId ?? -1),
        ) ??
        editable.find((item) => item.role === "owner") ??
        editable[0] ??
        null;
      return { ...publicMe(context.identity), catalog, catalogs };
    } catch (error) {
      if (error instanceof AppError && error.code === "UNAUTHORIZED") {
        return null;
      }
      throw error;
    }
  },
);

export const getApiKeys = createServerFn({ method: "GET" }).handler(async () => {
  return listApiKeys(await getAuthContext());
});

export const addApiKey = createServerFn({ method: "POST" })
  .validator(z.object({ name: z.string().trim().min(1).max(100) }))
  .handler(async ({ data }) => createApiKey(await getAuthContext(), data));

export const removeApiKey = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.string().trim().min(1).max(128) }))
  .handler(async ({ data }) => revokeApiKey(await getAuthContext(), data.id));

export const addHousehold = createServerFn({ method: "POST" })
  .validator(
    z.object({
      name: z.string().trim().min(1).max(100),
      timezone: z.string().trim().min(1).max(100),
    }),
  )
  .handler(async ({ data }) => createHousehold(await getAuthContext(), data));

export const addCatalog = createServerFn({ method: "POST" })
  .validator(z.object({ name: z.string().trim().min(1).max(100) }))
  .handler(async ({ data }) => createCatalog(await getAuthContext(), data));
export const getCatalogMembers = createServerFn({ method: "GET" })
  .validator(z.object({ catalogId: z.number().int().positive() }))
  .handler(async ({ data }) =>
    listCatalogMembers(await selectCatalogContext(await getAuthContext(), data.catalogId)),
  );
export const shareCatalog = createServerFn({ method: "POST" })
  .validator(
    z.object({
      catalogId: z.number().int().positive(),
      username: z.string().trim().min(1).max(30),
      role: z.enum(["editor", "viewer"]),
    }),
  )
  .handler(async ({ data }) =>
    addCatalogMember(await selectCatalogContext(await getAuthContext(), data.catalogId), data),
  );
export const linkCatalog = createServerFn({ method: "POST" })
  .validator(
    z.object({ catalogId: z.number().int().positive(), householdId: z.number().int().positive() }),
  )
  .handler(async ({ data }) => attachCatalog(await getAuthContext(), data));
export const unshareCatalog = createServerFn({ method: "POST" })
  .validator(z.object({ catalogId: z.number().int().positive(), userId: z.string().min(1) }))
  .handler(async ({ data }) =>
    removeCatalogMember(
      await selectCatalogContext(await getAuthContext(), data.catalogId),
      data.userId,
    ),
  );

export const getSharing = createServerFn({ method: "GET" })
  .validator(z.object({ householdId: z.number().int().positive() }))
  .handler(async ({ data }) =>
    listHouseholdSharing(selectHouseholdContext(await getSessionContext(), data.householdId)),
  );

export const shareHouseholdCollection = createServerFn({ method: "POST" })
  .validator(
    z.object({
      householdId: z.number().int().positive(),
      catalogId: z.number().int().positive(),
      householdName: z.string().trim().min(1).max(100),
      role: z.enum(["viewer", "editor"]),
    }),
  )
  .handler(async ({ data }) => {
    const ctx = selectHouseholdContext(await getSessionContext(), data.householdId);
    return shareWithHousehold(await householdSelectedCatalog(ctx, data.catalogId), data);
  });

export const changeDefaultCollection = createServerFn({ method: "POST" })
  .validator(
    z.object({ householdId: z.number().int().positive(), catalogId: z.number().int().positive() }),
  )
  .handler(async ({ data }) =>
    setHouseholdDefault(
      selectHouseholdContext(await getSessionContext(), data.householdId),
      data.catalogId,
    ),
  );

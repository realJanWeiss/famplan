import {
  check,
  index,
  integer,
  real,
  sqliteTable,
  text,
  unique,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { sql } from "drizzle-orm";

const timestamp = (name: string) => integer(name, { mode: "timestamp_ms" });

// Better Auth's core schema. The table names intentionally use Better Auth's
// defaults so the Drizzle adapter can be passed this schema without a second
// authentication database.
export const user = sqliteTable(
  "user",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    email: text("email").notNull(),
    emailVerified: integer("email_verified", { mode: "boolean" }).notNull().default(false),
    image: text("image"),
    createdAt: timestamp("created_at").notNull(),
    updatedAt: timestamp("updated_at").notNull(),
    username: text("username").notNull(),
    displayUsername: text("display_username"),
    disabledAt: timestamp("disabled_at"),
  },
  (table) => ({
    emailUnique: uniqueIndex("user_email_unique").on(table.email),
    usernameUnique: uniqueIndex("user_username_unique").on(table.username),
  }),
);

export const session = sqliteTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: timestamp("expires_at").notNull(),
    token: text("token").notNull(),
    createdAt: timestamp("created_at").notNull(),
    updatedAt: timestamp("updated_at").notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (table) => ({
    tokenUnique: uniqueIndex("session_token_unique").on(table.token),
    userIndex: index("session_user_id_idx").on(table.userId),
  }),
);

export const account = sqliteTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    issuer: text("issuer").notNull().default("local:credential"),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at"),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at"),
    scope: text("scope"),
    password: text("password"),
    createdAt: timestamp("created_at").notNull(),
    updatedAt: timestamp("updated_at").notNull(),
  },
  (table) => ({
    issuerAccountUnique: uniqueIndex("account_issuer_account_unique").on(
      table.issuer,
      table.accountId,
    ),
    userIndex: index("account_user_id_idx").on(table.userId),
  }),
);

export const verification = sqliteTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at").notNull(),
  updatedAt: timestamp("updated_at").notNull(),
});

// Better Auth uses this table when rate limiting is configured with the D1
// database. Keeping it in the application schema makes the limit durable
// across Worker isolates instead of relying on process memory.
export const rateLimit = sqliteTable(
  "rate_limit",
  {
    id: text("id").primaryKey(),
    key: text("key").notNull(),
    count: integer("count").notNull(),
    lastRequest: integer("last_request").notNull(),
  },
  (table) => ({ keyUnique: uniqueIndex("rate_limit_key_unique").on(table.key) }),
);

// Better Auth serializes arrays and JSON itself for the SQLite adapter.

export const jwks = sqliteTable("jwks", {
  id: text("id").primaryKey(),
  publicKey: text("public_key").notNull(),
  privateKey: text("private_key").notNull(),
  createdAt: timestamp("created_at").notNull(),
  expiresAt: timestamp("expires_at"),
  alg: text("alg"),
  crv: text("crv"),
});

export const oauthClient = sqliteTable(
  "oauth_client",
  {
    id: text("id").primaryKey(),
    clientId: text("client_id").notNull().unique(),
    clientSecret: text("client_secret"),
    clientDiscoveryId: text("client_discovery_id"),
    disabled: integer("disabled", { mode: "boolean" }),
    skipConsent: integer("skip_consent", { mode: "boolean" }),
    enableEndSession: integer("enable_end_session", { mode: "boolean" }),
    subjectType: text("subject_type"),
    scopes: text("scopes"),
    clientCredentialsScopes: text("client_credentials_scopes"),
    userId: text("user_id").references(() => user.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at"),
    updatedAt: timestamp("updated_at"),
    name: text("name"),
    uri: text("uri"),
    icon: text("icon"),
    contacts: text("contacts"),
    tos: text("tos"),
    policy: text("policy"),
    softwareId: text("software_id"),
    softwareVersion: text("software_version"),
    softwareStatement: text("software_statement"),
    redirectUris: text("redirect_uris").notNull(),
    postLogoutRedirectUris: text("post_logout_redirect_uris"),
    backchannelLogoutUri: text("backchannel_logout_uri"),
    backchannelLogoutSessionRequired: integer("backchannel_logout_session_required", {
      mode: "boolean",
    }),
    tokenEndpointAuthMethod: text("token_endpoint_auth_method"),
    applicationType: text("application_type"),
    jwks: text("jwks"),
    jwksUri: text("jwks_uri"),
    grantTypes: text("grant_types"),
    responseTypes: text("response_types"),
    requirePKCE: integer("require_pkce", { mode: "boolean" }),
    dpopBoundAccessTokens: integer("dpop_bound_access_tokens", { mode: "boolean" }),
    referenceId: text("reference_id"),
    metadata: text("metadata"),
  },
  (table) => ({
    userIdIndex: index("oauth_client_userId_idx").on(table.userId),
  }),
);

export const oauthResource = sqliteTable("oauth_resource", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull().unique(),
  name: text("name").notNull(),
  accessTokenTtl: integer("access_token_ttl"),
  refreshTokenTtl: integer("refresh_token_ttl"),
  signingAlgorithm: text("signing_algorithm"),
  signingKeyId: text("signing_key_id"),
  allowedScopes: text("allowed_scopes"),
  customClaims: text("custom_claims"),
  dpopBoundAccessTokensRequired: integer("dpop_bound_access_tokens_required", { mode: "boolean" }),
  disabled: integer("disabled", { mode: "boolean" }),
  createdAt: timestamp("created_at"),
  updatedAt: timestamp("updated_at"),
  policyVersion: integer("policy_version"),
  metadata: text("metadata"),
});

export const oauthClientResource = sqliteTable(
  "oauth_client_resource",
  {
    id: text("id").primaryKey(),
    clientId: text("client_id")
      .notNull()
      .references(() => oauthClient.clientId, { onDelete: "cascade" }),
    resourceId: text("resource_id")
      .notNull()
      .references(() => oauthResource.identifier, { onDelete: "cascade" }),
    metadata: text("metadata"),
    createdAt: timestamp("created_at"),
  },
  (table) => ({
    clientIdIndex: index("oauth_client_resource_clientId_idx").on(table.clientId),
    resourceIdIndex: index("oauth_client_resource_resourceId_idx").on(table.resourceId),
    clientResourceUnique: uniqueIndex("oauth_client_resource_unique").on(
      table.clientId,
      table.resourceId,
    ),
  }),
);

export const oauthRefreshToken = sqliteTable(
  "oauth_refresh_token",
  {
    id: text("id").primaryKey(),
    token: text("token").notNull().unique(),
    clientId: text("client_id")
      .notNull()
      .references(() => oauthClient.clientId, { onDelete: "cascade" }),
    sessionId: text("session_id").references(() => session.id, { onDelete: "set null" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    referenceId: text("reference_id"),
    authorizationCodeId: text("authorization_code_id"),
    resources: text("resources"),
    requestedUserInfoClaims: text("requested_user_info_claims"),
    expiresAt: timestamp("expires_at").notNull(),
    createdAt: timestamp("created_at").notNull(),
    revoked: timestamp("revoked"),
    rotatedAt: timestamp("rotated_at"),
    rotationReplayResponse: text("rotation_replay_response"),
    rotationReplayExpiresAt: timestamp("rotation_replay_expires_at"),
    authTime: timestamp("auth_time"),
    confirmation: text("confirmation"),
    scopes: text("scopes").notNull(),
  },
  (table) => ({
    clientIdIndex: index("oauth_refresh_token_clientId_idx").on(table.clientId),
    sessionIdIndex: index("oauth_refresh_token_sessionId_idx").on(table.sessionId),
    userIdIndex: index("oauth_refresh_token_userId_idx").on(table.userId),
    authorizationCodeIdIndex: index("oauth_refresh_token_authorizationCodeId_idx").on(
      table.authorizationCodeId,
    ),
  }),
);

export const oauthAccessToken = sqliteTable(
  "oauth_access_token",
  {
    id: text("id").primaryKey(),
    token: text("token").notNull().unique(),
    clientId: text("client_id")
      .notNull()
      .references(() => oauthClient.clientId, { onDelete: "cascade" }),
    sessionId: text("session_id").references(() => session.id, { onDelete: "set null" }),
    userId: text("user_id").references(() => user.id, { onDelete: "cascade" }),
    referenceId: text("reference_id"),
    authorizationCodeId: text("authorization_code_id"),
    resources: text("resources"),
    requestedUserInfoClaims: text("requested_user_info_claims"),
    refreshId: text("refresh_id").references(() => oauthRefreshToken.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at").notNull(),
    createdAt: timestamp("created_at").notNull(),
    revoked: timestamp("revoked"),
    confirmation: text("confirmation"),
    scopes: text("scopes").notNull(),
  },
  (table) => ({
    clientIdIndex: index("oauth_access_token_clientId_idx").on(table.clientId),
    sessionIdIndex: index("oauth_access_token_sessionId_idx").on(table.sessionId),
    userIdIndex: index("oauth_access_token_userId_idx").on(table.userId),
    authorizationCodeIdIndex: index("oauth_access_token_authorizationCodeId_idx").on(
      table.authorizationCodeId,
    ),
    refreshIdIndex: index("oauth_access_token_refreshId_idx").on(table.refreshId),
  }),
);

export const oauthConsent = sqliteTable(
  "oauth_consent",
  {
    id: text("id").primaryKey(),
    clientId: text("client_id")
      .notNull()
      .references(() => oauthClient.clientId, { onDelete: "cascade" }),
    userId: text("user_id").references(() => user.id, { onDelete: "cascade" }),
    referenceId: text("reference_id"),
    resources: text("resources"),
    requestedUserInfoClaims: text("requested_user_info_claims"),
    scopes: text("scopes").notNull(),
    createdAt: timestamp("created_at").notNull(),
    updatedAt: timestamp("updated_at").notNull(),
  },
  (table) => ({
    clientIdIndex: index("oauth_consent_clientId_idx").on(table.clientId),
    userIdIndex: index("oauth_consent_userId_idx").on(table.userId),
    userClientIndex: index("oauth_consent_user_client_idx").on(table.userId, table.clientId),
  }),
);

export const oauthClientAssertion = sqliteTable("oauth_client_assertion", {
  id: text("id").primaryKey(),
  expiresAt: timestamp("expires_at").notNull(),
});

export const households = sqliteTable(
  "households",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    name: text("name").notNull(),
    timezone: text("timezone").notNull(),
    createdAt: timestamp("created_at").notNull(),
  },
  (table) => ({ nameUnique: uniqueIndex("households_name_unique").on(table.name) }),
);

export const householdMembers = sqliteTable(
  "household_members",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    householdId: integer("household_id")
      .notNull()
      .references(() => households.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    role: text("role").notNull(),
  },
  (table) => ({
    householdUserUnique: unique("household_members_household_user_unique").on(
      table.householdId,
      table.userId,
    ),
    householdIndex: index("household_members_household_idx").on(table.householdId),
    userIndex: index("household_members_user_idx").on(table.userId),
  }),
);

export const apiKeys = sqliteTable(
  "api_keys",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    keyPrefix: text("key_prefix").notNull(),
    keyHash: text("key_hash").notNull(),
    expiresAt: timestamp("expires_at").notNull(),
    lastUsedAt: timestamp("last_used_at"),
    revokedAt: timestamp("revoked_at"),
    createdAt: timestamp("created_at").notNull(),
  },
  (table) => ({
    keyPrefixUnique: uniqueIndex("api_keys_key_prefix_unique").on(table.keyPrefix),
    keyHashUnique: uniqueIndex("api_keys_key_hash_unique").on(table.keyHash),
    userIndex: index("api_keys_user_idx").on(table.userId),
  }),
);

export const catalogs = sqliteTable("catalogs", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  createdByUserId: text("created_by_user_id").references(() => user.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at").notNull(),
});

export const catalogMembers = sqliteTable(
  "catalog_members",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    catalogId: integer("catalog_id")
      .notNull()
      .references(() => catalogs.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    role: text("role").notNull(),
  },
  (table) => ({
    memberUnique: unique("catalog_members_catalog_user_unique").on(table.catalogId, table.userId),
    roleCheck: check(
      "catalog_members_role_valid",
      sql`${table.role} IN ('owner', 'editor', 'viewer')`,
    ),
  }),
);

export const householdCatalogs = sqliteTable(
  "household_catalogs",
  {
    householdId: integer("household_id")
      .notNull()
      .references(() => households.id, { onDelete: "cascade" }),
    catalogId: integer("catalog_id")
      .notNull()
      .references(() => catalogs.id, { onDelete: "cascade" }),
    accessRole: text("access_role").notNull().default("viewer"),
    isDefault: integer("is_default", { mode: "boolean" }).notNull().default(false),
  },
  (table) => ({
    accessRoleCheck: check(
      "household_catalogs_access_role_valid",
      sql`${table.accessRole} IN ('viewer', 'editor')`,
    ),
    linkUnique: unique("household_catalogs_household_catalog_unique").on(
      table.householdId,
      table.catalogId,
    ),
  }),
);

export const units = sqliteTable(
  "units",
  {
    code: text("code").primaryKey(),
    name: text("name").notNull(),
    symbol: text("symbol").notNull(),
    dimension: text("dimension").notNull(),
    baseMultiplier: real("base_multiplier").notNull(),
  },
  (table) => ({
    dimensionCheck: check(
      "units_dimension_valid",
      sql`${table.dimension} IN ('mass', 'volume', 'count')`,
    ),
    multiplierCheck: check("units_base_multiplier_positive", sql`${table.baseMultiplier} > 0`),
  }),
);

export const products = sqliteTable(
  "products",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    catalogId: integer("catalog_id")
      .notNull()
      .references(() => catalogs.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    normalizedName: text("normalized_name").notNull(),
    defaultUnitCode: text("default_unit_code").references(() => units.code, {
      onDelete: "set null",
    }),
    archivedAt: timestamp("archived_at"),
    createdAt: timestamp("created_at").notNull(),
    updatedAt: timestamp("updated_at").notNull(),
  },
  (table) => ({
    catalogNameUnique: unique("products_catalog_normalized_name_unique").on(
      table.catalogId,
      table.normalizedName,
    ),
    catalogIndex: index("products_catalog_idx").on(table.catalogId),
  }),
);

export const recipes = sqliteTable(
  "recipes",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    catalogId: integer("catalog_id")
      .notNull()
      .references(() => catalogs.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description"),
    servings: real("servings").notNull(),
    createdByUserId: text("created_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at").notNull(),
    updatedAt: timestamp("updated_at").notNull(),
  },
  (table) => ({
    catalogIndex: index("recipes_catalog_idx").on(table.catalogId),
    servingsCheck: check("recipes_servings_positive", sql`${table.servings} > 0`),
  }),
);

export const recipeIngredients = sqliteTable(
  "recipe_ingredients",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    recipeId: integer("recipe_id")
      .notNull()
      .references(() => recipes.id, { onDelete: "cascade" }),
    productId: integer("product_id")
      .notNull()
      .references(() => products.id),
    position: integer("position").notNull(),
    quantityValue: real("quantity_value"),
    unitCode: text("unit_code").references(() => units.code, { onDelete: "set null" }),
    optional: integer("optional", { mode: "boolean" }).notNull().default(false),
    note: text("note"),
  },
  (table) => ({
    recipePositionUnique: unique("recipe_ingredients_recipe_position_unique").on(
      table.recipeId,
      table.position,
    ),
    positionCheck: check("recipe_ingredients_position_nonnegative", sql`${table.position} >= 0`),
    quantityCheck: check(
      "recipe_ingredients_quantity_nonnegative",
      sql`${table.quantityValue} IS NULL OR ${table.quantityValue} >= 0`,
    ),
    quantityUnitCheck: check(
      "recipe_ingredients_quantity_unit_pair",
      sql`(${table.quantityValue} IS NULL AND ${table.unitCode} IS NULL) OR (${table.quantityValue} IS NOT NULL AND ${table.unitCode} IS NOT NULL)`,
    ),
    optionalCheck: check("recipe_ingredients_optional_boolean", sql`${table.optional} IN (0, 1)`),
  }),
);

export const recipeSteps = sqliteTable(
  "recipe_steps",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    recipeId: integer("recipe_id")
      .notNull()
      .references(() => recipes.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    instruction: text("instruction").notNull(),
  },
  (table) => ({
    recipePositionUnique: unique("recipe_steps_recipe_position_unique").on(
      table.recipeId,
      table.position,
    ),
    positionCheck: check("recipe_steps_position_nonnegative", sql`${table.position} >= 0`),
  }),
);

export const recipeReviews = sqliteTable(
  "recipe_reviews",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    recipeId: integer("recipe_id")
      .notNull()
      .references(() => recipes.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    rating: integer("rating").notNull(),
    comment: text("comment"),
    createdAt: timestamp("created_at").notNull(),
    updatedAt: timestamp("updated_at").notNull(),
  },
  (table) => ({
    recipeMemberUnique: unique("recipe_reviews_recipe_user_unique").on(
      table.recipeId,
      table.userId,
    ),
    ratingCheck: check("recipe_reviews_rating_range", sql`${table.rating} BETWEEN 1 AND 5`),
  }),
);

export const shoppingLists = sqliteTable(
  "shopping_lists",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    householdId: integer("household_id")
      .notNull()
      .references(() => households.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    systemKey: text("system_key"),
    createdAt: timestamp("created_at").notNull(),
    updatedAt: timestamp("updated_at").notNull(),
  },
  (table) => ({
    householdNameUnique: unique("shopping_lists_household_name_unique").on(
      table.householdId,
      table.name,
    ),
    householdSystemUnique: unique("shopping_lists_household_system_unique").on(
      table.householdId,
      table.systemKey,
    ),
    systemKeyCheck: check(
      "shopping_lists_system_key_valid",
      sql`${table.systemKey} IS NULL OR ${table.systemKey} = 'grocery'`,
    ),
    householdIndex: index("shopping_lists_household_idx").on(table.householdId),
  }),
);

export const shoppingListItems = sqliteTable(
  "shopping_list_items",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    shoppingListId: integer("shopping_list_id")
      .notNull()
      .references(() => shoppingLists.id, { onDelete: "cascade" }),
    productId: integer("product_id")
      .notNull()
      .references(() => products.id),
    quantityValue: real("quantity_value").notNull(),
    unitCode: text("unit_code")
      .notNull()
      .references(() => units.code),
    note: text("note"),
    revision: integer("revision").notNull().default(0),
    checkedAt: timestamp("checked_at"),
    checkedByMemberId: integer("checked_by_member_id").references(() => householdMembers.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at").notNull(),
    updatedAt: timestamp("updated_at").notNull(),
  },
  (table) => ({
    quantityCheck: check(
      "shopping_list_items_quantity_nonnegative",
      sql`${table.quantityValue} >= 0`,
    ),
  }),
);

export const inventoryItems = sqliteTable(
  "inventory_items",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    householdId: integer("household_id")
      .notNull()
      .references(() => households.id, { onDelete: "cascade" }),
    productId: integer("product_id")
      .notNull()
      .references(() => products.id),
    revision: integer("revision").notNull().default(1),
    quantityValue: real("quantity_value").notNull(),
    unitCode: text("unit_code")
      .notNull()
      .references(() => units.code),
    expirationDate: text("expiration_date"),
    note: text("note"),
    createdAt: timestamp("created_at").notNull(),
    updatedAt: timestamp("updated_at").notNull(),
  },
  (table) => ({
    quantityCheck: check("inventory_items_quantity_nonnegative", sql`${table.quantityValue} >= 0`),
    householdIndex: index("inventory_items_household_idx").on(table.householdId),
  }),
);

// Immutable purchase history deliberately has no foreign keys to deletable source or stock rows.
export const shoppingTransferReceipts = sqliteTable("shopping_transfer_receipts", {
  id: text("id").primaryKey(),
  householdId: integer("household_id")
    .notNull()
    .references(() => households.id, { onDelete: "cascade" }),
  sourceItemId: integer("source_item_id").notNull().unique(),
  sourceRevision: integer("source_revision").notNull(),
  checkSource: integer("check_source", { mode: "boolean" }).notNull().default(false),
  memberId: integer("member_id"),
  productId: integer("product_id").notNull(),
  productName: text("product_name").notNull(),
  quantityValue: real("quantity_value").notNull(),
  unitCode: text("unit_code")
    .notNull()
    .references(() => units.code),
  expirationDate: text("expiration_date"),
  note: text("note"),
  inventoryItemId: integer("inventory_item_id"),
  createdAt: timestamp("created_at").notNull(),
});

export const groceryOperations = sqliteTable(
  "grocery_operations",
  {
    id: text("id").primaryKey(),
    householdId: integer("household_id")
      .notNull()
      .references(() => households.id, { onDelete: "cascade" }),
    previewToken: text("preview_token").notNull(),
    decisionsJson: text("decisions_json").notNull(),
    shoppingListId: integer("shopping_list_id").notNull(),
    createdAt: timestamp("created_at").notNull(),
  },
  (table) => ({
    householdPreviewUnique: unique("grocery_operations_household_preview_unique").on(
      table.householdId,
      table.previewToken,
    ),
  }),
);

export const todoRecurrences = sqliteTable(
  "todo_recurrences",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    householdId: integer("household_id")
      .notNull()
      .references(() => households.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    defaultAssigneeMemberId: integer("default_assignee_member_id").references(
      () => householdMembers.id,
      { onDelete: "set null" },
    ),
    startDate: text("start_date").notNull(),
    recurrenceRule: text("recurrence_rule").notNull(),
    endDate: text("end_date"),
    active: integer("active", { mode: "boolean" }).notNull().default(true),
    createdAt: timestamp("created_at").notNull(),
    updatedAt: timestamp("updated_at").notNull(),
  },
  (table) => ({
    activeCheck: check("todo_recurrences_active_boolean", sql`${table.active} IN (0, 1)`),
  }),
);

export const todos = sqliteTable(
  "todos",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    householdId: integer("household_id")
      .notNull()
      .references(() => households.id, { onDelete: "cascade" }),
    recurrenceId: integer("recurrence_id").references(() => todoRecurrences.id, {
      onDelete: "cascade",
    }),
    occurrenceDate: text("occurrence_date"),
    title: text("title").notNull(),
    assigneeMemberId: integer("assignee_member_id").references(() => householdMembers.id, {
      onDelete: "set null",
    }),
    dueDate: text("due_date"),
    status: text("status").notNull(),
    completedAt: timestamp("completed_at"),
    completedByMemberId: integer("completed_by_member_id").references(() => householdMembers.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at").notNull(),
    updatedAt: timestamp("updated_at").notNull(),
  },
  (table) => ({
    statusCheck: check(
      "todos_status_valid",
      sql`${table.status} IN ('open', 'completed', 'cancelled')`,
    ),
    recurrenceOccurrenceUnique: unique("todos_recurrence_occurrence_unique").on(
      table.recurrenceId,
      table.occurrenceDate,
    ),
    householdDueDateIndex: index("todos_household_due_date_idx").on(
      table.householdId,
      table.dueDate,
    ),
  }),
);

export const mealPlanItems = sqliteTable(
  "meal_plan_items",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    householdId: integer("household_id")
      .notNull()
      .references(() => households.id, { onDelete: "cascade" }),
    plannedDate: text("planned_date").notNull(),
    mealSlot: text("meal_slot").notNull(),
    recipeId: integer("recipe_id")
      .notNull()
      .references(() => recipes.id, { onDelete: "cascade" }),
    servings: real("servings").notNull(),
    createdByMemberId: integer("created_by_member_id").references(() => householdMembers.id, {
      onDelete: "set null",
    }),
    note: text("note"),
    createdAt: timestamp("created_at").notNull(),
    updatedAt: timestamp("updated_at").notNull(),
  },
  (table) => ({
    dateSlotUnique: unique("meal_plan_items_household_date_slot_unique").on(
      table.householdId,
      table.plannedDate,
      table.mealSlot,
    ),
    slotCheck: check(
      "meal_plan_items_slot_valid",
      sql`${table.mealSlot} IN ('breakfast', 'lunch', 'dinner')`,
    ),
    servingsCheck: check("meal_plan_items_servings_positive", sql`${table.servings} > 0`),
    householdDateIndex: index("meal_plan_household_date_idx").on(
      table.householdId,
      table.plannedDate,
    ),
  }),
);

export const schema = {
  user,
  session,
  account,
  verification,
  rateLimit,
  jwks,
  oauthClient,
  oauthResource,
  oauthClientResource,
  oauthRefreshToken,
  oauthAccessToken,
  oauthConsent,
  oauthClientAssertion,
  households,
  householdMembers,
  catalogs,
  catalogMembers,
  householdCatalogs,
  apiKeys,
  units,
  products,
  recipes,
  recipeIngredients,
  recipeSteps,
  recipeReviews,
  shoppingLists,
  shoppingListItems,
  inventoryItems,
  shoppingTransferReceipts,
  groceryOperations,
  todoRecurrences,
  todos,
  mealPlanItems,
};

export type UserRow = typeof user.$inferSelect;
export type HouseholdRow = typeof households.$inferSelect;
export type HouseholdMemberRow = typeof householdMembers.$inferSelect;
export type ApiKeyRow = typeof apiKeys.$inferSelect;
export type ProductRow = typeof products.$inferSelect;
export type RecipeRow = typeof recipes.$inferSelect;

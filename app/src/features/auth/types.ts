export type User = {
  id: string;
  username: string;
  display_name: string;
};

export type Household = {
  id: number;
  name: string;
  timezone: string;
  member_id?: number;
  role?: string;
};

export type Membership = {
  id: number;
  role: string;
};

export type Catalog = {
  id: number;
  name: string;
  role: string;
  household_ids: number[];
  default_household_ids?: number[];
};

export type MeResponse = {
  user: User;
  household: Household | null;
  membership: Membership | null;
  households: Household[];
  catalog: Catalog | null;
  catalogs: Catalog[];
};

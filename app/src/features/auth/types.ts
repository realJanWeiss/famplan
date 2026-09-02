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

export type MeResponse = {
  user: User;
  household: Household;
  membership: Membership;
  households: Household[];
};

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { authClient } from "./client";
import { clearShoppingOfflineData } from "../shopping/offline";
import { meQueryOptions } from "./queries";

export type LoginFormValues = {
  username: string;
  password: string;
};

function setScopeCookie(name: "household" | "catalog", householdId: number | null) {
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  const cookie =
    householdId === null
      ? `famplan_${name}=; Path=/; Max-Age=0; SameSite=Lax`
      : `famplan_${name}=${encodeURIComponent(String(householdId))}; Path=/; SameSite=Lax`;
  document.cookie = `${cookie}${secure}`;
}

export function useSession() {
  const queryClient = useQueryClient();
  const router = useRouter();
  const [loginError, setLoginError] = useState(false);
  const me = useQuery(meQueryOptions);
  const loginMutation = useMutation({
    mutationFn: async ({ username, password }: { username: string; password: string }) => {
      const result = await authClient.signIn.username({ username, password });
      if (result.error) {
        throw new Error(result.error.message || "invalid credentials");
      }
      return result.data;
    },
    onSuccess: async () => {
      setLoginError(false);
      await queryClient.invalidateQueries({ queryKey: meQueryOptions.queryKey });
    },
    onError: () => setLoginError(true),
  });

  function signIn(values: LoginFormValues) {
    loginMutation.mutate(values);
  }

  async function signOut() {
    clearShoppingOfflineData();
    await authClient.signOut();
    setScopeCookie("household", null);
    setScopeCookie("catalog", null);
    await queryClient.cancelQueries();
    queryClient.removeQueries({
      predicate: ({ queryKey }) => queryKey[0] !== "me" && queryKey[0] !== "health",
    });
    queryClient.setQueryData(meQueryOptions.queryKey, null);
  }

  async function selectHousehold(householdId: number) {
    if (!me.data?.households.some((household) => household.id === householdId)) {
      return;
    }
    if (householdId === me.data.household?.id) return;
    clearShoppingOfflineData();
    await queryClient.cancelQueries({ predicate: ({ queryKey }) => queryKey[0] !== "me" });
    queryClient.removeQueries({
      predicate: ({ queryKey }) => queryKey[0] !== "me" && queryKey[0] !== "health",
    });
    setScopeCookie("household", householdId);
    await queryClient.invalidateQueries({ queryKey: meQueryOptions.queryKey });
    await router.invalidate();
  }

  return {
    catalog: me.data?.catalog,
    catalogs: me.data?.catalogs ?? [],
    user: me.data?.user,
    household: me.data?.household,
    membership: me.data?.membership,
    households: me.data?.households ?? [],
    loading: loginMutation.isPending || me.isPending,
    checkingSession: me.isPending,
    authenticated: me.data !== undefined && me.data !== null,
    loginError,
    needsLogin: me.data === null || me.isError,
    signIn,
    signOut,
    selectHousehold,
  };
}

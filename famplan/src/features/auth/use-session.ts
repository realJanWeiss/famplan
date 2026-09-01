import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { currentUser, login, removeStoredToken, storedToken, storeToken } from "../../api/client";

export function useSession() {
  const queryClient = useQueryClient();
  const [token, setToken] = useState<string | null>(null);
  const [hasCheckedStorage, setHasCheckedStorage] = useState(false);
  const [loginError, setLoginError] = useState(false);

  useEffect(() => {
    setToken(storedToken());
    setHasCheckedStorage(true);
  }, []);

  const me = useQuery({
    queryKey: ["me", token],
    queryFn: () => currentUser(token!),
    enabled: token !== null,
    retry: false,
  });
  const loginMutation = useMutation({
    mutationFn: ({ username, password }: { username: string; password: string }) =>
      login(username, password),
    onSuccess: (result) => {
      storeToken(result.token);
      setToken(result.token);
      setLoginError(false);
    },
    onError: () => setLoginError(true),
  });

  function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    loginMutation.mutate({
      username: String(form.get("username") ?? ""),
      password: String(form.get("password") ?? ""),
    });
  }

  function signOut() {
    removeStoredToken();
    setToken(null);
    queryClient.removeQueries({ queryKey: ["me"] });
  }

  return {
    token,
    user: me.data?.user,
    household: me.data?.household,
    membership: me.data?.membership,
    // Keep the authenticated app mounted during background refetches. A child
    // route also observes this query, so unmounting it while `isFetching` is
    // true would cause it to remount and trigger another stale-query fetch.
    loading: loginMutation.isPending || !hasCheckedStorage || (token !== null && me.isPending),
    checkingSession: !hasCheckedStorage || (token !== null && me.isPending),
    authenticated: me.data !== undefined,
    loginError,
    needsLogin: hasCheckedStorage && (token === null || me.isError),
    signIn,
    signOut,
  };
}

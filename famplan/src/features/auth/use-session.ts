import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { currentUser } from "../../api/client";
import { authClient } from "./client";

export function useSession() {
  const queryClient = useQueryClient();
  const [loginError, setLoginError] = useState(false);
  const me = useQuery({
    queryKey: ["me"],
    queryFn: () => currentUser(),
    retry: false,
  });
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
      await queryClient.invalidateQueries({ queryKey: ["me"] });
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

  async function signOut() {
    await authClient.signOut();
    queryClient.removeQueries({ queryKey: ["me"] });
  }

  return {
    user: me.data?.user,
    household: me.data?.household,
    membership: me.data?.membership,
    loading: loginMutation.isPending || me.isPending,
    checkingSession: me.isPending,
    authenticated: me.data !== undefined,
    loginError,
    needsLogin: me.isError,
    signIn,
    signOut,
  };
}

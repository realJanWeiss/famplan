import { createFileRoute } from "@tanstack/react-router";
import { OAuthLogin } from "../features/auth/oauth-pages";

export const Route = createFileRoute("/oauth/login")({
  headers: () => ({ "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" }),
  component: OAuthLogin,
});

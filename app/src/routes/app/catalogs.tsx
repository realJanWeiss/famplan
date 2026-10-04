import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/app/catalogs")({
  beforeLoad: () => {
    throw redirect({ to: "/app/sharing", replace: true });
  },
});

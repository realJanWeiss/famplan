import { HeadContent, Scripts, createRootRouteWithContext } from "@tanstack/react-router";

import { Kicker } from "../components/ui/text";
import styles from "../components/layout/public-page.module.css";
import appCss from "../styles.css?url";

import type { QueryClient } from "@tanstack/react-query";

interface MyRouterContext {
  queryClient: QueryClient;
}

export const Route = createRootRouteWithContext<MyRouterContext>()({
  notFoundComponent: RootNotFound,
  head: () => ({
    meta: [
      {
        charSet: "utf-8",
      },
      {
        name: "viewport",
        content: "width=device-width, initial-scale=1, viewport-fit=cover",
      },
      {
        title: "Famplan",
      },
    ],
    links: [
      {
        rel: "stylesheet",
        href: appCss,
      },
    ],
  }),
  shellComponent: RootDocument,
});

function RootNotFound() {
  return (
    <main className={styles.shell}>
      <section className={styles.welcomeCard} aria-labelledby="not-found-heading">
        <Kicker>404</Kicker>
        <h1 className={styles.title} id="not-found-heading">
          Page not found
        </h1>
        <p className={styles.welcomeDescription}>That Famplan page does not exist.</p>
      </section>
    </main>
  );
}

function RootDocument({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

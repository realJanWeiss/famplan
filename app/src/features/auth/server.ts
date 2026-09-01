import { createServerFn } from "@tanstack/react-start";
import { getAppContext, publicMe } from "../../server/context";

export const getMe = createServerFn({ method: "GET" }).handler(async () => {
  const context = await getAppContext();
  return publicMe(context.identity);
});

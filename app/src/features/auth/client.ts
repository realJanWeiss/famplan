import { createAuthClient } from "better-auth/client";
import { oauthProviderClient } from "@better-auth/oauth-provider/client";
import { usernameClient } from "better-auth/client/plugins";

// Better Auth uses same-origin requests and HttpOnly cookies. No access token
// is exposed to React or stored in localStorage.
export const authClient = createAuthClient({
  plugins: [usernameClient(), oauthProviderClient()],
});

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "../../components/ui/button";
import { Panel } from "../../components/ui/panel";
import { FormError, Kicker } from "../../components/ui/text";
import { disconnectMcpClient, getMcpConnections } from "./oauth-server";
import styles from "./mcp-connections.module.css";

export function McpConnections() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["mcp-connections"], queryFn: () => getMcpConnections() });
  const disconnect = useMutation({
    mutationFn: (id: string) => disconnectMcpClient({ data: { id } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["mcp-connections"] }),
  });
  return (
    <div className={styles.stack}>
      <Panel>
        <Kicker>Connect a client</Kicker>
        <h2 className={styles.title}>Connect with OAuth</h2>
        <p className={styles.description}>
          Add this server URL in your MCP client. A browser will open so you can sign in and approve
          access to your Famplan account.
        </p>
        {query.data && (
          <p className={styles.secret}>
            <code>{query.data.endpoint}</code>
          </p>
        )}
        <p className={styles.hint}>
          Approved clients can use Famplan tools in the households and collections you can access.
        </p>
      </Panel>
      <Panel>
        <Kicker>Your account</Kicker>
        <h2 className={styles.title}>Connected clients</h2>
        {query.isPending && <p>Loading connections…</p>}
        {query.isError && <FormError>Could not load connections.</FormError>}
        {query.data?.connections.length === 0 && (
          <p className={styles.empty}>No connected clients yet.</p>
        )}
        <ul className={styles.list}>
          {query.data?.connections.map((connection) => (
            <li className={styles.connectionRow} key={connection.id}>
              <div>
                <strong>{connection.name ?? "MCP client"}</strong>
                <span className={styles.meta}>{connection.clientId}</span>
              </div>
              <Button
                variant="secondary"
                disabled={disconnect.isPending}
                onClick={() => disconnect.mutate(connection.id)}
              >
                Disconnect
              </Button>
            </li>
          ))}
        </ul>
        {disconnect.isError && (
          <FormError>Could not disconnect this client. Please try again.</FormError>
        )}
      </Panel>
    </div>
  );
}

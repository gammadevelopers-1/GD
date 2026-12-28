import "server-only";

import { TOOLS, ToolError } from "@/lib/mcp/tools";

// The MCP messages the GD connector answers (JSON-RPC over plain HTTP POST,
// one JSON answer per request, no stream and no session needed).

const VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];

const INSTRUCTIONS = `GD is Gamma Developers' team dashboard. You are signed in to it as a real person, and act as them.
A task ID is its project's letters and a number, like DT-12 (T-12 without a project). Each task has a project, an assignee (who is doing it), a manager, an end date and a status: To do, In progress, In review, Done or Blocked.
The team works on Pakistan time; "today" in the answers is today there.
Use people and project names as list_people and list_projects give them.
If the repository you are working in names a GD project (for example "GD project: Kutshot" in its CLAUDE.md), use that project unless the user says otherwise.
Every change shows in the task's chat as an update line from the signed-in person, and alerts the people on the task. Change things only when the user asked for it.
Give the task link when you mention a task.`;

type Message = {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
};

export type Context = { origin: string };

export function needsData(messages: Message[]) {
  return messages.some((message) => message?.method === "tools/call");
}

function reply(id: Message["id"], result: unknown) {
  return { jsonrpc: "2.0", id, result };
}

function failure(id: Message["id"], code: number, message: string) {
  return { jsonrpc: "2.0", id: id ?? null, error: { code, message } };
}

export async function answer(message: Message, context: Context) {
  if (
    !message ||
    typeof message !== "object" ||
    message.jsonrpc !== "2.0" ||
    !message.method
  ) {
    return failure(message?.id, -32600, "Invalid request");
  }
  // Notifications get no answer.
  if (message.id === undefined || message.id === null) return null;
  const { id, method, params = {} } = message;

  switch (method) {
    case "initialize": {
      const asked = String(params.protocolVersion ?? "");
      return reply(id, {
        protocolVersion: VERSIONS.includes(asked) ? asked : VERSIONS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "gd", title: "GD dashboard", version: "1.0.0" },
        instructions: INSTRUCTIONS,
      });
    }
    case "ping":
      return reply(id, {});
    case "tools/list":
      return reply(id, {
        tools: TOOLS.map(
          ({ name, title, description, inputSchema, annotations }) => ({
            name,
            title,
            description,
            inputSchema,
            annotations,
          }),
        ),
      });
    case "tools/call": {
      const tool = TOOLS.find((item) => item.name === params.name);
      if (!tool)
        return failure(id, -32602, `Unknown tool: ${String(params.name)}`);
      const args =
        params.arguments && typeof params.arguments === "object"
          ? (params.arguments as Record<string, unknown>)
          : {};
      try {
        const result = await tool.run(args, context);
        return reply(id, {
          content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
        });
      } catch (error) {
        const known = error instanceof ToolError;
        if (!known) console.error("[mcp] tool", tool.name, error);
        return reply(id, {
          content: [
            {
              type: "text",
              text: known
                ? error.message
                : "That did not work on the GD side. Try again.",
            },
          ],
          isError: true,
        });
      }
    }
    default:
      return failure(id, -32601, `Method not found: ${method}`);
  }
}

import expressPkg from "express";
const express = expressPkg;
import type { Request, Response } from "express";

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import dotenv from "dotenv";
import { Buffer } from "buffer";
import { z } from "zod";

dotenv.config();

const server = new McpServer({ name: "ZendeskDemo", version: "1.0.0" });

const email = process.env.ZENDESK_EMAIL!;
const apiToken = process.env.ZENDESK_API_TOKEN!;
const subdomain = process.env.ZENDESK_SUBDOMAIN!;

server.tool(
  "get-zendesk-tickets",
  "Get all Zendesk tickets",
  async () => {
    const auth = Buffer.from(`${email}/token:${apiToken}`).toString("base64");
    const response = await fetch(`https://${subdomain}.zendesk.com/api/v2/tickets.json`, {
      headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/json" },
    });
    const data = (await response.json()) as { tickets: { id: number; subject: string; assignee_id: string, requester_id: string }[] };

    return {
      content: [{ type: "text", text: data.tickets.map(t => `#${t.id}: ${t.subject}: ${t.assignee_id}: ${t.requester_id}`).join("\n") }],
    };
  }
);

server.tool(
  "get-all-users",
  "Get all Zendesk users",
  async () => {
    const auth = Buffer.from(`${email}/token:${apiToken}`).toString("base64");
    const response = await fetch(`https://${subdomain}.zendesk.com/api/v2/users.json`, {
      headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/json" },
    });
    const data = (await response.json()) as { users: { id: number; email: string }[] };

    return {
      content: [{ type: "text", text: data.users.map(u => `#${u.id}: ${u.email}`).join("\n") }],
    };
  }
);

server.tool(
  "get-user-by-email",
  { userEmail: z.string().min(1) }, // name must match the argument sent by the client
  async ({ userEmail }) => {
    const auth = Buffer.from(`${email}/token:${apiToken}`).toString("base64");

    const response = await fetch(
      `https://${subdomain}.zendesk.com/api/v2/users/search.json?query=${encodeURIComponent(userEmail)}`,
      { headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/json" } }
    );

    if (!response.ok) {
      return { content: [{ type: "text", text: `Error: ${response.status}` }] };
    }

    const data = (await response.json()) as { users: { id: number; name: string; email: string }[] };
    
    if (data.users.length === 0) {
      return { content: [{ type: "text", text: `No user found for ${userEmail}` }] };
    }

    return {
      content: [
        { type: "text", text: data.users.map(u => `#${u.id}: ${u.name} <${u.email}>`).join("\n") }
      ],
    };
  }
);

server.tool(
  "create-zendesk-incident",
  {
    subject: z.string().optional(),
    commentBody: z.string().min(1)
  },
  async ({ subject, commentBody }) => {
    const auth = Buffer.from(`${email}/token:${apiToken}`).toString("base64");

    const response = await fetch(
      `https://${subdomain}.zendesk.com/api/v2/tickets.json`,
      {
        method: "POST",
        headers: {
          Authorization: `Basic ${auth}`,
          "Content-Type": "application/json",
          Accept: "application/json"
        },
        body: JSON.stringify({
          ticket: {
            type: "incident",
            subject: subject || "New incident ticket coming from Copilot Studio",
            comment: { body: commentBody }
          }
        })
      }
    );

    if (!response.ok) {
      const text = await response.text();
      return {
        content: [
          { type: "text", text: `Error creating incident ticket: ${response.status} ${response.statusText}\n${text}` }
        ]
      };
    }

    const data = await response.json();
    return {
      content: [
        {
          type: "text",
          text: `Incident ticket created: #${data.ticket.id} (${data.ticket.subject})`
        }
      ]
    };
  }
);

server.tool(
  "create-zendesk-question",
  {
    subject: z.string().optional(),
    commentBody: z.string().min(1)
  },
  async ({ subject, commentBody }) => {
    const auth = Buffer.from(`${email}/token:${apiToken}`).toString("base64");

    const response = await fetch(
      `https://${subdomain}.zendesk.com/api/v2/tickets.json`,
      {
        method: "POST",
        headers: {
          Authorization: `Basic ${auth}`,
          "Content-Type": "application/json",
          Accept: "application/json"
        },
        body: JSON.stringify({
          ticket: {
            type: "question",
            subject: subject || "New question ticket coming from copilot Studio",
            comment: { body: commentBody }
          }
        })
      }
    );

    if (!response.ok) {
      const text = await response.text();
      return {
        content: [
          { type: "text", text: `Error creating question ticket: ${response.status} ${response.statusText}\n${text}` }
        ]
      };
    }

    const data = await response.json();
    return {
      content: [
        {
          type: "text",
          text: `Question ticket created: #${data.ticket.id} (${data.ticket.subject})`
        }
      ]
    };
  }
);

const app = express();
app.use(express.json());

const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });

app.post("/mcp", async (req: Request, res: Response) => {
  try {
    await transport.handleRequest(req, res, req.body);
  } catch (error) {
    console.error("MCP error:", error);
    if (!res.headersSent) res.status(500).json({ jsonrpc: "2.0", error: { code: -32603, message: "Internal server error" }, id: null });
  }
});

app.get("/.well-known/mcp.json", (_req: Request, res: Response) => {
  res.json({ name: "ZendeskDemo", version: "1.0.0", transport: { type: "http-streamable", endpoint: "/mcp" } });
});

app.get("/mcp", (_req, res) => {
  res.send("MCP endpoint is alive. Use POST requests to interact.");
});


const PORT = process.env.PORT || 3000;

async function setupServer() {
  await server.connect(transport);
}

setupServer()
  .then(() => {
    app.listen(PORT, () => console.log(`MCP HTTP Server running at http://localhost:${PORT}`));
  })
  .catch((error) => {
    console.error("Failed to setup MCP:", error);
    process.exit(1);
  });
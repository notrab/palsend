import { Mastra } from "@mastra/core/mastra";
import { registerApiRoute } from "@mastra/core/server";
import { PinoLogger } from "@mastra/loggers";
import { LibSQLStore } from "@mastra/libsql";
import { emailPenpalWorkflow } from "./workflows/email-penpal";
import { penpalAgent } from "./agents/penpal-agent";
import { z } from "zod";

export const mastra = new Mastra({
  workflows: { emailPenpalWorkflow },
  agents: { penpalAgent },
  server: {
    apiRoutes: [
      registerApiRoute("/webhook/email", {
        method: "POST",
        handler: async (c) => {
          try {
            const body = (await c.req.json()) as any;
            const mastraInstance = c.get("mastra");

            console.log("📧 Received email webhook:", body);

            // Parse different webhook formats
            let emailData: {
              email_id: string;
              from: string;
              subject: string;
            };

            // Handle Resend webhook format
            if (body.type === "email.received" && body.data) {
              emailData = {
                email_id:
                  body.data.email_id ||
                  body.data.message_id ||
                  String(Date.now()),
                from: body.data.from,
                subject: body.data.subject || "No Subject",
              };
            }
            // Handle generic webhook format
            else {
              const inputSchema = z.object({
                id: z.string().optional(),
                email_id: z.string().optional(),
                from: z.email("Valid sender email required"),
                subject: z.string(),
                text: z.string().optional(),
              });

              const validated = inputSchema.parse(body);

              emailData = {
                email_id:
                  validated.id || validated.email_id || String(Date.now()),
                from: validated.from,
                subject: validated.subject,
              };
            }

            console.log("📨 Processed email data:", emailData);

            // Get the workflow
            const workflow = mastraInstance.getWorkflow("emailPenpalWorkflow");

            if (!workflow) {
              console.error("❌ Workflow not found: emailPenpalWorkflow");
              return c.json({ error: "Workflow not found" }, 404);
            }

            // Execute the workflow asynchronously (don't wait for completion)
            workflow
              .createRunAsync()
              .then((run) => {
                return run.start({
                  inputData: emailData,
                });
              })
              .then((result) => {
                console.log("✅ Email penpal workflow completed:", result);
              })
              .catch((error: any) => {
                console.error("❌ Workflow execution failed:", error);
              });

            // Return immediate success response
            return c.json({
              success: true,
              message: "Email received and workflow triggered",
              email_id: emailData.email_id,
            });
          } catch (error) {
            console.error("❌ Error processing webhook:", error);

            if (error instanceof z.ZodError) {
              return c.json(
                {
                  error: "Invalid webhook payload",
                },
                400,
              );
            }

            return c.json(
              {
                error: "Webhook processing failed",
                message:
                  error instanceof Error ? error.message : "Unknown error",
              },
              500,
            );
          }
        },
      }),
    ],
  },
  storage: new LibSQLStore({
    // stores observability, scores, ... into memory storage, if it needs to persist, change to file:../mastra.db
    url: ":memory:",
  }),
  logger: new PinoLogger({
    name: "Mastra",
    level: "info",
  }),
  telemetry: {
    // Telemetry is deprecated and will be removed in the Nov 4th release
    enabled: false,
  },
  observability: {
    // Enables DefaultExporter and CloudExporter for AI tracing
    default: { enabled: true },
  },
});

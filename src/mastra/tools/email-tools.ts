import { createTool } from "@mastra/core/tools";
import { z } from "zod";
import { Resend } from "resend";

const resend = new Resend(process.env.RESEND_API_KEY!);

// Helper functions
function extractEmail(from: string): string {
  const match = from.match(/<(.+)>/);
  return match ? match[1] : from;
}

function stripHtml(html: string): string {
  return html.replace(/<[^>]*>/g, "").trim();
}

export const receiveEmailTool = createTool({
  id: "receive-email",
  description: "Fetches and parses email content from Resend",
  inputSchema: z.object({
    email_id: z.string().describe("The email ID from Resend"),
    from: z.string().describe("The from field of the email"),
  }),
  outputSchema: z.object({
    userEmail: z.email(),
    userMessage: z.string(),
  }),
  execute: async ({ context }) => {
    const { email_id, from } = context;

    // Fetch email content from Resend
    const { data: email } = await resend.emails.receiving.get(email_id);

    const userEmail = extractEmail(from);
    const userMessage = email?.text || stripHtml(email?.html || "");

    return {
      userEmail,
      userMessage,
    };
  },
});

export const sendEmailTool = createTool({
  id: "send-email",
  description: "Sends an email reply via Resend",
  inputSchema: z.object({
    to: z.email().describe("Recipient email address"),
    subject: z.string().describe("Email subject line"),
    message: z.string().describe("Email message content"),
  }),
  outputSchema: z.object({
    sent: z.boolean(),
    messageId: z.string().optional(),
  }),
  execute: async ({ context }) => {
    const { to, subject, message } = context;

    const result = await resend.emails.send({
      from: process.env.PENPAL_FROM_EMAIL || "AI Penpal <ash@email.notrab.dev>",
      to: [to],
      subject,
      text: message,
    });

    return {
      sent: true,
      messageId: result.data?.id,
    };
  },
});

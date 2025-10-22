import { createWorkflow, createStep } from "@mastra/core/workflows";
import { z } from "zod";
import { receiveEmailTool, sendEmailTool } from "../tools/email-tools";

// Schema definitions
const emailReceivedSchema = z.object({
  email_id: z.string(),
  from: z.string(),
  subject: z.string(),
});

const emailDataSchema = z.object({
  userEmail: z.email(),
  subject: z.string(),
  userMessage: z.string(),
});

const aiResponseSchema = z.object({
  aiResponse: z.string(),
  userEmail: z.email(),
  subject: z.string(),
});

const sentEmailSchema = z.object({
  sent: z.boolean(),
  messageId: z.string().optional(),
});

// Helper function
function generateConversationId(subject: string, userEmail: string): string {
  // Normalize subject by removing Re:, Fwd:, etc.
  const normalizedSubject = subject
    .replace(/^(Re|Fwd|RE|FW):\s*/gi, "")
    .trim()
    .toLowerCase();
  return `${normalizedSubject}:${userEmail}`;
}

// Step 1: Receive email using the tool
const receiveEmail = createStep({
  id: "receive-email",
  description: "Fetches and parses the received email",
  inputSchema: emailReceivedSchema,
  outputSchema: emailDataSchema,
  execute: async ({ inputData, runtimeContext }) => {
    const { email_id, from, subject } = inputData;

    const result = await receiveEmailTool.execute({
      context: {
        email_id,
        from,
      },
      runtimeContext,
    });

    return {
      userEmail: result.userEmail,
      subject,
      userMessage: result.userMessage,
    };
  },
});

// Step 2: Generate AI response using the agent
const generateResponse = createStep({
  id: "generate-response",
  description: "Generates AI penpal response using Mastra Agent with memory",
  inputSchema: emailDataSchema,
  outputSchema: aiResponseSchema,
  execute: async ({ inputData, mastra }) => {
    const { userEmail, subject, userMessage } = inputData;
    const conversationId = generateConversationId(subject, userEmail);

    const agent = mastra?.getAgent("penpalAgent");
    if (!agent) {
      throw new Error("Penpal agent not found");
    }

    console.log("🤖 Calling agent with:", {
      userMessage: userMessage.substring(0, 100) + "...",
      conversationId,
      userEmail,
    });

    // Use the agent's generate method with thread ID and resource ID for conversation continuity
    const response = await agent.generate(userMessage, {
      threadId: conversationId,
      resourceId: userEmail,
    });

    console.log("📝 Agent response object:", JSON.stringify(response, null, 2));

    const aiResponse = response.text || "";

    // Validate that we got a response
    if (!aiResponse || aiResponse.trim().length === 0) {
      throw new Error(
        `AI agent returned empty response. Response object: ${JSON.stringify(response)}. Check OpenAI API key and model configuration.`,
      );
    }

    return {
      aiResponse,
      userEmail,
      subject,
    };
  },
});

// Step 3: Send email reply using the tool
const sendReply = createStep({
  id: "send-reply",
  description: "Sends the AI response via email",
  inputSchema: aiResponseSchema,
  outputSchema: sentEmailSchema,
  execute: async ({ inputData, runtimeContext }) => {
    const { userEmail, subject, aiResponse } = inputData;

    // Double-check we have content before attempting to send
    if (!aiResponse || aiResponse.trim().length === 0) {
      throw new Error(
        "Cannot send email: AI response is empty. This should have been caught in the previous step.",
      );
    }

    const result = await sendEmailTool.execute({
      context: {
        to: userEmail,
        subject: `Re: ${subject}`,
        message: aiResponse,
      },
      runtimeContext,
    });

    return result;
  },
});

// Create the workflow by chaining steps
export const emailPenpalWorkflow = createWorkflow({
  id: "email-penpal",
  inputSchema: emailReceivedSchema,
  outputSchema: sentEmailSchema,
})
  .then(receiveEmail)
  .then(generateResponse)
  .then(sendReply)
  .commit();

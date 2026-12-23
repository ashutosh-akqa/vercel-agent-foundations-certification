"use client";

import { useState } from "react";
import { BarChart3, RotateCcw, SquarePen } from "lucide-react";
import { AdminSandboxTerminal } from "@/components/admin-sandbox-terminal";
import {
  AdminMemoryNote,
  AdminToolActivity,
} from "@/components/admin-tool-activity";
import {
  Conversation,
  ConversationContent,
  ConversationEmptyState,
  ConversationScrollButton,
} from "@/components/ai-elements/conversation";
import {
  Message,
  MessageContent,
  MessageResponse,
} from "@/components/ai-elements/message";
import {
  PromptInput,
  PromptInputBody,
  PromptInputButton,
  PromptInputFooter,
  type PromptInputMessage,
  PromptInputSubmit,
  PromptInputTextarea,
  PromptInputTools,
} from "@/components/ai-elements/prompt-input";
import { Shimmer } from "@/components/ai-elements/shimmer";
import { Suggestion, Suggestions } from "@/components/ai-elements/suggestion";
import { Button } from "@/components/ui/button";
import { useWorkflowChat } from "@/hooks/use-workflow-chat";
import type { AdminAgentUIMessage } from "@/lib/admin-agent";

const SUGGESTIONS = [
  "Which products have the highest return rate in the last 30 days?",
  "Which top sellers are running low on stock?",
  "Are there urgent support tickets still open?",
  "Summarize revenue for the last 7 days",
];

export function AdminAgentChat() {
  const [input, setInput] = useState("");
  const {
    messages,
    status,
    sendMessage,
    stop,
    retry,
    newConversation,
    error,
  } = useWorkflowChat<AdminAgentUIMessage>({
    api: "/api/admin/chat",
    storageKey: "ship-it-shop:admin-chat",
    // Back-office data stays in this tab only.
    storage: "session",
  });

  const busy = status === "submitted" || status === "streaming";

  const send = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || busy) return;
    void sendMessage({ text: trimmed });
  };

  const handleSubmit = (message: PromptInputMessage) => {
    send(message.text);
    setInput("");
  };

  const waitingForReply =
    status === "submitted" ||
    (status === "streaming" && messages.at(-1)?.role !== "assistant");

  return (
    <div className="flex h-full min-h-0 flex-col">
      <Conversation className="flex-1" aria-label="Store admin conversation">
        <ConversationContent className="gap-4 p-3 sm:p-4">
          {messages.length === 0 ? (
            <ConversationEmptyState>
              <BarChart3 className="size-8 text-muted-foreground" aria-hidden="true" />
              <div className="space-y-1">
                <h2 className="text-sm font-medium">Store operations assistant</h2>
                <p className="max-w-sm text-sm text-muted-foreground">
                  Ask about support tickets, returns, inventory, or sales. I
                  read live store data, compute results in a sandbox, and
                  remember the preferences you share.
                </p>
              </div>
            </ConversationEmptyState>
          ) : (
            messages.map((message) => (
              <div key={message.id} className="flex flex-col gap-2">
                {message.parts.map((part, i) => {
                  const key = `${message.id}-${i}`;
                  switch (part.type) {
                    case "text":
                      return (
                        <Message key={key} from={message.role}>
                          <MessageContent>
                            <MessageResponse>{part.text}</MessageResponse>
                          </MessageContent>
                        </Message>
                      );
                    case "tool-bash":
                      return <AdminSandboxTerminal key={key} invocation={part} />;
                    case "tool-saveMemory":
                      return <AdminMemoryNote key={key} invocation={part} />;
                    case "tool-getSupportTickets":
                    case "tool-getReturnsHistory":
                    case "tool-getInventoryStock":
                    case "tool-getSalesAnalytics":
                    case "tool-searchProducts":
                    case "tool-getAllCategories":
                      return (
                        <AdminToolActivity
                          key={key}
                          toolName={part.type.slice("tool-".length)}
                          part={part}
                        />
                      );
                    default:
                      return null;
                  }
                })}
              </div>
            ))
          )}

          {waitingForReply && (
            <div role="status" aria-live="polite" className="px-1">
              <Shimmer as="span" className="text-sm">
                Thinking…
              </Shimmer>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="space-y-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm"
            >
              <p className="font-medium text-destructive">
                The admin agent ran into a problem.
              </p>
              <p className="text-muted-foreground">
                Try again, or start a new conversation.
              </p>
              <div className="flex gap-2">
                <Button size="sm" variant="outline" onClick={() => void retry()}>
                  <RotateCcw className="size-3.5" aria-hidden="true" />
                  Try again
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => void newConversation()}
                >
                  New conversation
                </Button>
              </div>
            </div>
          )}
        </ConversationContent>
        <ConversationScrollButton />
      </Conversation>

      <div className="flex flex-col gap-3 border-t p-3">
        {messages.length === 0 && (
          <Suggestions aria-label="Suggested questions">
            {SUGGESTIONS.map((s) => (
              <Suggestion key={s} suggestion={s} onClick={send} />
            ))}
          </Suggestions>
        )}
        <PromptInput onSubmit={handleSubmit}>
          <PromptInputBody>
            <PromptInputTextarea
              value={input}
              onChange={(e) => setInput(e.currentTarget.value)}
              placeholder="Ask the admin agent…"
              aria-label="Message the admin agent"
            />
          </PromptInputBody>
          <PromptInputFooter>
            <PromptInputTools>
              {messages.length > 0 && (
                <PromptInputButton
                  size="sm"
                  onClick={() => void newConversation()}
                  aria-label="Start a new conversation"
                >
                  <SquarePen className="size-4" aria-hidden="true" />
                  New conversation
                </PromptInputButton>
              )}
            </PromptInputTools>
            <PromptInputSubmit
              status={status}
              onStop={() => void stop()}
              disabled={!busy && !input.trim()}
            />
          </PromptInputFooter>
        </PromptInput>
      </div>
    </div>
  );
}

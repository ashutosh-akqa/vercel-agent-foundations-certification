"use client";

import { useState } from "react";
import { Bot, RotateCcw, SquarePen } from "lucide-react";
import { AgentCategoryList } from "@/components/agent-category-list";
import { AgentProductCard } from "@/components/agent-product-card";
import { AgentProductList } from "@/components/agent-product-list";
import { AgentReturnStatus } from "@/components/agent-return-status";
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
import { Suggestion } from "@/components/ai-elements/suggestion";
import { Button } from "@/components/ui/button";
import { useWorkflowChat } from "@/hooks/use-workflow-chat";
import type { ShoppingAgentUIMessage } from "@/lib/agent";

const STARTERS = [
  "What categories do you have?",
  "Show me hoodies",
  "I'd like to return an order",
];

export function AgentChat() {
  const [input, setInput] = useState("");
  const {
    messages,
    status,
    sendMessage,
    stop,
    retry,
    newConversation,
    error,
  } = useWorkflowChat<ShoppingAgentUIMessage>({
    api: "/api/chat",
    storageKey: "ship-it-shop:shopping-chat",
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

  const lastMessage = messages.at(-1);
  const waitingForReply =
    status === "submitted" ||
    (status === "streaming" && lastMessage?.role !== "assistant");

  return (
    <div className="flex h-full min-h-0 flex-col">
      <Conversation className="flex-1" aria-label="Shopping assistant conversation">
        <ConversationContent className="gap-4 p-3">
          {messages.length === 0 ? (
            <ConversationEmptyState>
              <Bot className="size-8 text-muted-foreground" aria-hidden="true" />
              <div className="space-y-1">
                <h2 className="text-sm font-medium">
                  Hi! I'm the Ship It Shop assistant
                </h2>
                <p className="text-sm text-muted-foreground">
                  Ask me to find products, explain an item, or return an
                  order.
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-2 pt-2">
                {STARTERS.map((s) => (
                  <Suggestion key={s} suggestion={s} onClick={send} />
                ))}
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
                    case "tool-searchProducts":
                      return <AgentProductList key={key} invocation={part} />;
                    case "tool-getProductDetails":
                      return <AgentProductCard key={key} invocation={part} />;
                    case "tool-getAllCategories":
                      return (
                        <AgentCategoryList
                          key={key}
                          invocation={part}
                          disabled={busy}
                          onSelect={(name) => send(`Show me ${name}`)}
                        />
                      );
                    case "tool-returnOrder":
                      return <AgentReturnStatus key={key} invocation={part} />;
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
                The assistant ran into a problem.
              </p>
              <p className="text-muted-foreground">
                Your conversation is saved. Try again, or start a new chat.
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
                  New chat
                </Button>
              </div>
            </div>
          )}
        </ConversationContent>
        <ConversationScrollButton />
      </Conversation>

      <div className="border-t p-3">
        <PromptInput onSubmit={handleSubmit}>
          <PromptInputBody>
            <PromptInputTextarea
              value={input}
              onChange={(e) => setInput(e.currentTarget.value)}
              placeholder="Ask about products or returns…"
              aria-label="Message the shopping assistant"
            />
          </PromptInputBody>
          <PromptInputFooter>
            <PromptInputTools>
              {messages.length > 0 && (
                <PromptInputButton
                  size="sm"
                  onClick={() => void newConversation()}
                  aria-label="Start a new chat"
                >
                  <SquarePen className="size-4" aria-hidden="true" />
                  New chat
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

"use client";

import { useChat } from "@ai-sdk/react";
import { WorkflowChatTransport } from "@ai-sdk/workflow/client";
import { isToolUIPart, type UIMessage } from "ai";
import { useCallback, useEffect, useRef, useState } from "react";

interface UseWorkflowChatOptions {
  /** Chat endpoint. Reconnects go to `${api}/{runId}/stream`. */
  api: string;
  /** Namespace for this chat's saved state; keeps agents' conversations apart. */
  storageKey: string;
  /** `session` keeps the conversation to the current tab. */
  storage?: "local" | "session";
}

function getStore(kind: "local" | "session"): Storage | null {
  try {
    return kind === "session" ? window.sessionStorage : window.localStorage;
  } catch {
    return null;
  }
}

/**
 * `useChat` wired to a durable chat workflow.
 *
 * - The transport reconnects by itself when a stream drops mid-reply.
 * - The active run id is saved while a reply is streaming, so after a page
 *   refresh the chat re-attaches to the same run instead of starting it again.
 * - Only settled messages are saved: an in-flight assistant reply is left out
 *   because resuming replays it from the run's durable stream, which avoids
 *   showing it twice.
 */
export function useWorkflowChat<M extends UIMessage>({
  api,
  storageKey,
  storage = "local",
}: UseWorkflowChatOptions) {
  const messagesKey = `${storageKey}:messages`;
  const runKey = `${storageKey}:run`;

  const [transport] = useState(
    () =>
      new WorkflowChatTransport<M>({
        api,
        onChatSendMessage: (response) => {
          const runId = response.headers.get("x-workflow-run-id");
          if (runId) getStore(storage)?.setItem(runKey, runId);
        },
        onChatEnd: () => getStore(storage)?.removeItem(runKey),
        prepareReconnectToStreamRequest: ({ api: defaultApi, ...rest }) => {
          const runId = getStore(storage)?.getItem(runKey);
          return {
            ...rest,
            api: runId
              ? `${api}/${encodeURIComponent(runId)}/stream`
              : defaultApi,
          };
        },
      }),
  );

  // A failed run (e.g. the model call gave up after retries) ends its stream
  // cleanly, so a reply that finishes without closing text is treated as an error.
  const [incompleteReply, setIncompleteReply] = useState(false);

  const chat = useChat<M>({
    transport,
    onError: (error) => {
      // The saved run no longer exists (e.g. expired), so stop trying to resume it.
      if (/\b404\b/.test(error.message)) getStore(storage)?.removeItem(runKey);
    },
    onFinish: ({ message, isAbort, isError }) => {
      if (isAbort || isError) return;
      const last = message.role === "assistant" ? message.parts.at(-1) : undefined;
      if (last?.type !== "text" || !last.text.trim()) setIncompleteReply(true);
    },
  });
  const { messages, status, setMessages, resumeStream, clearError } = chat;

  useEffect(() => {
    if (status === "submitted") setIncompleteReply(false);
  }, [status]);

  const error =
    chat.error ??
    (incompleteReply
      ? new Error("The assistant couldn't finish this reply.")
      : undefined);
  const [hydrated, setHydrated] = useState(false);

  // Restore the saved conversation after mount (storage isn't available
  // during server rendering), then resume a reply that was still streaming.
  useEffect(() => {
    const store = getStore(storage);
    try {
      const saved = store?.getItem(messagesKey);
      if (saved) setMessages(JSON.parse(saved) as M[]);
    } catch {
      store?.removeItem(messagesKey);
    }
    if (store?.getItem(runKey)) void resumeStream();
    setHydrated(true);
    // Run once on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const lastSaved = useRef<string | null>(null);
  useEffect(() => {
    if (!hydrated) return;
    const store = getStore(storage);
    if (!store) return;
    const replyIsResumable =
      status === "submitted" ||
      status === "streaming" ||
      store.getItem(runKey) !== null;
    const settled =
      replyIsResumable && messages.at(-1)?.role === "assistant"
        ? messages.slice(0, -1)
        : messages;
    const serialized = JSON.stringify(settled);
    if (serialized === lastSaved.current) return;
    lastSaved.current = serialized;
    try {
      store.setItem(messagesKey, serialized);
    } catch {
      // Storage full or disabled: the chat still works, it just won't persist.
    }
  }, [hydrated, messages, status, storage, messagesKey, runKey]);

  /** Stop streaming here. The server-side run is left to finish on its own. */
  const stop = useCallback(async () => {
    getStore(storage)?.removeItem(runKey);
    await chat.stop();
  }, [chat, runKey, storage]);

  /** After an error, re-attach to the unfinished run if there is one; otherwise ask again. */
  const retry = useCallback(async () => {
    clearError();
    setIncompleteReply(false);
    const last = messages.at(-1);
    const toolsAlreadyRan =
      incompleteReply &&
      last?.role === "assistant" &&
      last.parts.some(
        (part) => isToolUIPart(part) && part.state === "output-available",
      );
    if (toolsAlreadyRan) {
      // Regenerating would run the tools again (e.g. file a second return).
      await chat.sendMessage({ text: "Please finish your previous answer." });
      return;
    }
    if (getStore(storage)?.getItem(runKey)) {
      const last = messages.at(-1);
      if (last?.role === "assistant") setMessages(messages.slice(0, -1));
      await resumeStream();
    } else {
      await chat.regenerate();
    }
  }, [
    chat,
    clearError,
    incompleteReply,
    messages,
    resumeStream,
    runKey,
    setMessages,
    storage,
  ]);

  const newConversation = useCallback(async () => {
    const store = getStore(storage);
    store?.removeItem(runKey);
    store?.removeItem(messagesKey);
    lastSaved.current = null;
    await chat.stop();
    clearError();
    setIncompleteReply(false);
    setMessages([]);
  }, [chat, clearError, messagesKey, runKey, setMessages, storage]);

  return { ...chat, error, hydrated, stop, retry, newConversation };
}

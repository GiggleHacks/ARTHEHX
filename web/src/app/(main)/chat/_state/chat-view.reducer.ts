import { mergeActivities } from "@/lib/activity-merge";
import {
  createRequests,
  isRequestAction,
  type RequestAction,
  type Requests,
  requestReducer,
} from "@/lib/reducers/request";
import { mergePatch, setSlice } from "@/lib/reducers/slice";
import type { Activity, ChatAttachment } from "@/lib/types";

export type ChatViewRequest = "send" | "stop" | "upload";

/**
 * Live draft of the turn in flight, fed by the conversation's SSE stream. It is
 * never persisted: the transcript rows replace it once the turn lands them, and
 * `at` (ms, last fragment) drives the stall indicator.
 */
export type ChatStream = {
  phase: "waiting" | "thinking" | "tool";
  tool?: string;
  thinking: string;
  answer: string;
  tokens: number;
  at: number;
};

export type ChatTranscript = {
  messages: Activity[];
  running: boolean;
  historyLoaded: boolean;
  hasMore: boolean;
  stream: ChatStream | null;
};

export type ChatComposer = {
  input: string;
  /** Already uploaded (under sessions/conv-<id>/uploads/), sent with the next message. */
  attachments: ChatAttachment[];
};

export type ChatViewState = {
  transcript: ChatTranscript;
  composer: ChatComposer;
  requests: Requests<ChatViewRequest>;
};

export type ChatViewInitial = { input?: string; attachments?: ChatAttachment[] } | undefined;

export type ChatViewAction =
  | RequestAction<ChatViewRequest>
  // transcript
  | { type: "conversationReset" }
  | { type: "latestHistoryLoaded"; items: Activity[]; hasMore: boolean; running: boolean }
  | { type: "latestHistoryFailed" }
  | { type: "olderHistoryMerged"; items: Activity[]; hasMore: boolean }
  | { type: "messagesPolled"; items: Activity[]; running: boolean }
  | { type: "transcriptChanged"; patch: Partial<ChatTranscript> }
  // live stream (SSE); `at` is the frame time, used to detect a stall
  | { type: "streamOpened"; phase: ChatStream["phase"]; thinking?: string; answer?: string; tokens?: number }
  | { type: "streamDelta"; channel: "thinking" | "text"; text: string }
  | { type: "streamPhase"; phase: ChatStream["phase"]; tool?: string; tokens?: number }
  | { type: "streamEnded" }
  | { type: "streamClosed" }
  // composer
  | { type: "composerChanged"; patch: Partial<ChatComposer> }
  | { type: "attachmentsUploaded"; attachments: ChatAttachment[] }
  | { type: "attachmentRemoved"; path: string }
  | { type: "messageSendStarted" }
  | { type: "messageSendFailed"; input: string; attachments: ChatAttachment[] };

export function initChatViewState(initial: ChatViewInitial): ChatViewState {
  return {
    transcript: { messages: [], running: false, historyLoaded: false, hasMore: false, stream: null },
    composer: { input: initial?.input ?? "", attachments: initial?.attachments ?? [] },
    requests: createRequests<ChatViewRequest>(["send", "stop", "upload"]),
  };
}

function patchTranscript(state: ChatViewState, patch: Partial<ChatTranscript>): ChatViewState {
  return { ...state, transcript: { ...state.transcript, ...patch } };
}

// streamDraft merges one stream action into the draft, creating it when absent.
// A closed draft (null) stays closed until the stream opens again.
function streamDraft(state: ChatViewState, patch: Partial<ChatStream>, fresh: Partial<ChatStream> = {}): ChatViewState {
  const stream: ChatStream = {
    phase: "waiting",
    thinking: "",
    answer: "",
    tokens: 0,
    at: Date.now(),
    ...state.transcript.stream,
    ...fresh,
  };
  const next = { ...stream, ...patch, at: Date.now() };
  return patchTranscript(state, { stream: next });
}

export function chatViewReducer(state: ChatViewState, action: ChatViewAction): ChatViewState {
  if (isRequestAction<ChatViewRequest>(action)) {
    return setSlice(state, "requests", requestReducer(state.requests, action));
  }
  switch (action.type) {
    case "conversationReset": {
      const { messages, running, historyLoaded, hasMore, stream } = state.transcript;
      if (!messages.length && !running && !historyLoaded && !hasMore && !stream) return state;
      return patchTranscript(state, {
        messages: [],
        running: false,
        historyLoaded: false,
        hasMore: false,
        stream: null,
      });
    }
    case "latestHistoryLoaded":
      // Live messages polled meanwhile win over the history page; a turn seen running stays running.
      return patchTranscript(state, {
        messages: mergeActivities(action.items, state.transcript.messages),
        hasMore: action.hasMore,
        running: state.transcript.running || action.running,
        historyLoaded: true,
      });
    case "latestHistoryFailed":
      if (state.transcript.historyLoaded) return state;
      return patchTranscript(state, { historyLoaded: true });
    case "olderHistoryMerged":
      if (!action.items.length && action.hasMore === state.transcript.hasMore) return state;
      return patchTranscript(state, {
        messages: action.items.length
          ? mergeActivities(action.items, state.transcript.messages)
          : state.transcript.messages,
        hasMore: action.hasMore,
      });
    case "messagesPolled":
      // An idle poll (nothing new, same running flag) returns the same state.
      if (!action.items.length && action.running === state.transcript.running) return state;
      return patchTranscript(state, {
        messages: action.items.length
          ? mergeActivities(state.transcript.messages, action.items)
          : state.transcript.messages,
        running: action.running,
        // the run's rows are persisted once it stops; the live draft has served.
        stream: action.running ? state.transcript.stream : null,
      });
    case "transcriptChanged":
      return setSlice(state, "transcript", mergePatch(state.transcript, action.patch));

    case "streamOpened":
      // A snapshot carries the draft that already streamed (page opened mid-run).
      return patchTranscript(state, {
        running: true,
        stream: {
          phase: action.phase,
          thinking: action.thinking ?? "",
          answer: action.answer ?? "",
          tokens: action.tokens ?? 0,
          at: Date.now(),
        },
      });
    case "streamDelta": {
      const cur: ChatStream = state.transcript.stream ?? {
        phase: "waiting",
        thinking: "",
        answer: "",
        tokens: 0,
        at: Date.now(),
      };
      return patchTranscript(state, {
        stream: {
          ...cur,
          phase: action.channel === "thinking" ? "thinking" : cur.phase,
          thinking: action.channel === "thinking" ? cur.thinking + action.text : cur.thinking,
          answer: action.channel === "text" ? cur.answer + action.text : cur.answer,
          at: Date.now(),
        },
      });
    }
    case "streamPhase":
      if (!state.transcript.stream)
        return streamDraft(state, { phase: action.phase, tool: action.tool, tokens: action.tokens ?? 0 });
      return patchTranscript(state, {
        stream: {
          ...state.transcript.stream,
          phase: action.phase,
          tool: action.tool,
          tokens: action.tokens ?? state.transcript.stream.tokens,
          at: Date.now(),
        },
      });
    case "streamEnded":
      // Keep the draft on screen until the poll lands the persisted result row.
      if (!state.transcript.stream) return state;
      return patchTranscript(state, { stream: { ...state.transcript.stream, at: Date.now() } });
    case "streamClosed":
      return patchTranscript(state, { stream: null });

    case "composerChanged":
      return setSlice(state, "composer", mergePatch(state.composer, action.patch));
    case "attachmentsUploaded":
      return {
        ...state,
        composer: { ...state.composer, attachments: [...state.composer.attachments, ...action.attachments] },
      };
    case "attachmentRemoved":
      return {
        ...state,
        composer: {
          ...state.composer,
          attachments: state.composer.attachments.filter((x) => x.path !== action.path),
        },
      };
    case "messageSendStarted":
      // The composer is cleared eagerly; a failed send restores it.
      return {
        ...state,
        composer: { input: "", attachments: [] },
        requests: requestReducer<ChatViewRequest>(state.requests, { type: "request/started", key: "send" }),
      };
    case "messageSendFailed":
      return { ...state, composer: { input: action.input, attachments: action.attachments } };
  }
}

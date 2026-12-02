import { ArrowLeft, Globe, MessageSquareText, SendHorizontal } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';

import { ChatMessageItem, FailedQuestion, TypingIndicator } from '../../components/chat/ChatThread';
import { MachineContextPanel } from '../../components/chat/MachineContextPanel';
import { SourcePreview } from '../../components/chat/SourcePreview';
import { Alert, Button, ErrorState, PageLoader } from '../../components/ui';
import { useApi } from '../../hooks/useApi';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { parseApiError } from '../../lib/api';
import { PATHS } from '../../routes/paths';
import { chatService } from '../../services/chat.service';

const MAX_CHARS = 4000;
const POLL_MS = 3000;

function suggestions(session) {
  const list = [];
  if (session.errorCode) list.push(`What exactly does ${session.errorCode} mean on this machine?`);
  list.push('How do I carry out the first diagnostic step safely?');
  list.push('Which parts, tools or measurements will I need?');
  list.push('What should I check if the problem comes back after the fix?');
  return list;
}

function Composer({ disabled, busy, onSend, draft, setDraft, web, setWeb, usage }) {
  const ref = useRef(null);
  const limitReached = Boolean(usage?.limit) && usage.remaining === 0;
  const text = draft.trim();
  const canSend = !disabled && !busy && !limitReached && text.length >= 2;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  }, [draft]);

  const submit = (e) => {
    e.preventDefault();
    if (canSend) onSend(text);
  };

  return (
    <form onSubmit={submit} className="border-t border-steel-200 bg-surface p-3 sm:p-4">
      <div className="flex items-end gap-2 rounded-xl border border-steel-300 bg-surface px-3 py-2 focus-within:border-brand-500 focus-within:ring-2 focus-within:ring-brand-500/20">
        <label htmlFor="chat-input" className="sr-only">
          Ask a follow-up question
        </label>
        <textarea
          id="chat-input"
          ref={ref}
          rows={1}
          maxLength={MAX_CHARS}
          value={draft}
          disabled={disabled || limitReached}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) submit(e);
          }}
          placeholder={
            limitReached
              ? "Today's question limit is reached"
              : 'Ask about a step, a value, a part or what to check next…'
          }
          className="max-h-[200px] min-h-[24px] flex-1 resize-none bg-transparent py-1 text-sm text-steel-900 placeholder:text-steel-400 focus:outline-none disabled:cursor-not-allowed"
        />
        <Button
          type="submit"
          size="sm"
          leftIcon={SendHorizontal}
          disabled={!canSend}
          loading={busy}
          aria-label="Send question"
        >
          <span className="hidden sm:inline">Send</span>
        </Button>
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-steel-500">
        <label className="inline-flex cursor-pointer items-center gap-2">
          <input
            type="checkbox"
            className="size-4 rounded border-steel-300 text-brand-600 focus:ring-brand-500"
            checked={web}
            onChange={(e) => setWeb(e.target.checked)}
          />
          <Globe className="size-3.5" aria-hidden="true" />
          Also search official documentation online
        </label>
        <span className="flex items-center gap-3">
          {usage?.limit > 0 && (
            <span data-testid="chat-usage" className={limitReached ? 'text-danger-700' : ''}>
              {limitReached
                ? `Daily limit of ${usage.limit} answers reached; resets at midnight US Pacific time`
                : `${usage.remaining} of ${usage.limit} answers left today`}
            </span>
          )}
          <span className="hidden sm:inline">Enter to send · Shift+Enter for a new line</span>
        </span>
      </div>
    </form>
  );
}

function Conversation({ sessionId }) {
  const { data, loading, error, reload } = useApi(
    (signal) =>
      chatService.conversation(sessionId, { signal }).then((d) => ({ ...d, loadedAt: Date.now() })),
    [sessionId],
  );
  const { data: usage, reload: reloadUsage } = useApi(
    (signal) => chatService.usage({ signal }),
    [],
  );
  const [added, setAdded] = useState([]);
  const [pending, setPending] = useState(null); // { text, startedAt }
  const [failed, setFailed] = useState(null); // { text, error }
  const [draft, setDraft] = useState('');
  const [web, setWeb] = useState(false);
  const [preview, setPreview] = useState(null);
  const endRef = useRef(null);

  const session = data?.session;
  useDocumentTitle(session ? `Assistant · ${session.title}` : 'AI Assistant');
  const messages = [...(data?.messages ?? []), ...added];
  const serverBusy = Boolean(data?.pending) && !pending;

  // An answer started elsewhere (another tab) is still being generated: refresh until done.
  useEffect(() => {
    if (!serverBusy) return undefined;
    const id = setTimeout(() => {
      setAdded([]);
      reload();
    }, POLL_MS);
    return () => clearTimeout(id);
  }, [serverBusy, data, reload]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, pending, failed]);

  const send = async (text) => {
    setPending({ text, startedAt: Date.now() });
    setFailed(null);
    setDraft('');
    try {
      const result = await chatService.send(sessionId, text, { useWebSearch: web });
      setAdded((list) => [...list, result.userMessage, result.assistantMessage]);
    } catch (err) {
      setFailed({ text, error: parseApiError(err).message });
    } finally {
      setPending(null);
      reloadUsage();
    }
  };

  if (loading && !data) return <PageLoader message="Loading the conversation…" />;
  if (error && !data) {
    return (
      <ErrorState
        title="Could not load this conversation"
        message={error.message}
        onRetry={reload}
      />
    );
  }
  if (!session) return null;

  const ready = session.status === 'completed';
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button variant="ghost" size="sm" leftIcon={ArrowLeft} to={PATHS.assistant}>
          All conversations
        </Button>
        <p className="truncate text-sm text-steel-500" title={session.title}>
          {session.title}
        </p>
      </div>

      <MachineContextPanel session={session} />

      {!ready && (
        <Alert tone="info" title="The report is not ready yet">
          Follow-up questions can be asked once the analysis has finished.{' '}
          <Button variant="ghost" size="sm" to={PATHS.troubleshootingResult(session.id)}>
            View progress
          </Button>
        </Alert>
      )}

      <section
        aria-label="Conversation"
        className="flex min-h-[28rem] flex-col overflow-hidden rounded-card border border-steel-200 bg-steel-50 shadow-card"
      >
        <ol className="flex-1 space-y-5 overflow-y-auto p-4 sm:p-6" aria-live="polite">
          {!messages.length && !pending && !failed && ready && (
            <li className="mx-auto max-w-xl py-6 text-center">
              <MessageSquareText className="mx-auto size-8 text-brand-500" aria-hidden="true" />
              <h2 className="mt-2 font-semibold text-steel-900">Ask a follow-up question</h2>
              <p className="mt-1 text-sm text-steel-500">
                Answers use your documents for this machine and cite every source. Try:
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                {suggestions(session).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setDraft(s)}
                    className="rounded-full border border-steel-200 bg-surface px-3 py-1.5 text-xs text-steel-700 hover:border-brand-300 hover:bg-brand-50 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </li>
          )}
          {messages.map((m) => (
            <ChatMessageItem
              key={m.id}
              message={m}
              onPreview={setPreview}
              feedback={data?.feedback?.[m.id]}
            />
          ))}
          {pending && (
            <>
              <ChatMessageItem message={{ id: 'pending', role: 'user', content: pending.text }} />
              <TypingIndicator startedAt={pending.startedAt} />
            </>
          )}
          {serverBusy && <TypingIndicator startedAt={data.loadedAt} />}
          {failed && (
            <FailedQuestion
              text={failed.text}
              error={failed.error}
              onRetry={() => send(failed.text)}
              onEdit={() => {
                setDraft(failed.text);
                setFailed(null);
              }}
            />
          )}
          <li ref={endRef} aria-hidden="true" />
        </ol>
        <Composer
          disabled={!ready || serverBusy}
          busy={Boolean(pending)}
          onSend={send}
          draft={draft}
          setDraft={setDraft}
          web={web}
          setWeb={setWeb}
          usage={usage}
        />
      </section>

      <SourcePreview citation={preview} onClose={() => setPreview(null)} />
    </div>
  );
}

export default function ChatPage() {
  const { sessionId } = useParams();
  // A new key per session resets the local conversation state.
  return <Conversation key={sessionId} sessionId={sessionId} />;
}

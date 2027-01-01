import { useCallback, useEffect, useRef, useState } from 'react';
import type { ChatMessage, Conversation } from '@shared/remote';
import { get } from './api';
import { usePhone, usePolling } from './context';

const EVERY_MS = 3000;
/** Within this distance of the end, new messages keep it in sight. */
const NEAR_END = 120;

/** The conversation as messages. What the agent did between two of them is folded in one line. */
export function ConversationView({ id, working }: { id: string; working: boolean }) {
  const { t } = usePhone();
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const version = useRef('');
  const box = useRef<HTMLDivElement>(null);
  const atEnd = useRef(true);

  const load = useCallback(() => {
    get<Partial<Conversation>>(`sessions/${id}/conversation?version=${version.current}`).then(
      (next) => {
        if (!next.messages) return;
        version.current = next.version ?? '';
        setConversation(next as Conversation);
      },
      () => {},
    );
  }, [id]);
  usePolling(load, EVERY_MS);

  useEffect(() => {
    if (atEnd.current && box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [conversation, working]);

  const groups: Array<ChatMessage | ChatMessage[]> = [];
  for (const message of conversation?.messages ?? []) {
    const last = groups.at(-1);
    if (message.from !== 'tool') groups.push(message);
    else if (Array.isArray(last)) last.push(message);
    else groups.push([message]);
  }
  return (
    <div
      className="conversation"
      ref={box}
      onScroll={(e) => {
        const el = e.currentTarget;
        atEnd.current = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_END;
      }}
    >
      {conversation?.truncated && <p className="muted center">{t('phoneApp.older')}</p>}
      {conversation && groups.length === 0 && (
        <p className="muted center">{t('phoneApp.noConversation')}</p>
      )}
      {groups.map((item, index) =>
        Array.isArray(item) ? (
          <details key={index} className="tools">
            <summary>
              {item.length > 1 ? t('phoneApp.steps', { count: item.length }) : item[0]!.text}
            </summary>
            {item.length > 1 && item.map((tool, i) => <code key={i}>{tool.text}</code>)}
          </details>
        ) : (
          <Message key={index} message={item} />
        ),
      )}
      {working && <p className="typing">{t('phoneApp.working')}</p>}
    </div>
  );
}

function Message({ message }: { message: ChatMessage }) {
  // Odd parts are what was between ``` marks, with the language on their first line.
  const parts = message.text.split(/^```/m);
  return (
    <div className={`message ${message.from}`}>
      {parts.map((part, i) =>
        i % 2 ? (
          <pre key={i}>{part.replace(/^[^\n]*\n/, '').trimEnd()}</pre>
        ) : (
          part.trim() && <p key={i}>{part.trim()}</p>
        ),
      )}
    </div>
  );
}

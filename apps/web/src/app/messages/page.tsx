'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { io, Socket } from 'socket.io-client';
import { Flag, Send, ShieldBan } from 'lucide-react';
import { apiFetch, SOCKET_URL } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';

interface ConversationSummary {
  id: string;
  property: { id: string; title: string; locality: string };
  isBlocked: boolean;
  unread: boolean;
  participants: Array<{ userId: string; fullName: string; role: string }>;
  lastMessage: { body: string; createdAt: string } | null;
}

interface ChatMessage {
  id: string;
  conversationId: string;
  senderId: string;
  body: string;
  createdAt: string;
  sender: { id: string; fullName: string; role: string };
}

export default function MessagesPage() {
  const { user, loading: authLoading } = useAuth();
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [body, setBody] = useState('');
  const [socket, setSocket] = useState<Socket | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadConversations = useCallback(async () => {
    const rows = await apiFetch<ConversationSummary[]>('/conversations');
    setConversations(rows);
    if (!selectedId && rows[0]) {
      setSelectedId(rows[0].id);
    }
  }, [selectedId]);

  const loadMessages = useCallback(async (convId: string) => {
    const msgs = await apiFetch<ChatMessage[]>(`/conversations/${convId}/messages`);
    setMessages(msgs);
    await apiFetch(`/conversations/${convId}/read`, { method: 'POST' }).catch(() => {});
  }, []);

  useEffect(() => {
    if (authLoading || !user) return;
    loadConversations().catch(() => {});

    const s = io(SOCKET_URL, { withCredentials: true });
    s.on('message:new', (msg: ChatMessage) => {
      setMessages((prev) => {
        if (prev.some((m) => m.id === msg.id)) return prev;
        if (msg.conversationId === selectedId) {
          return [...prev, msg];
        }
        return prev;
      });
      loadConversations().catch(() => {});
    });
    setSocket(s);

    return () => {
      s.disconnect();
    };
  }, [authLoading, user, selectedId, loadConversations]);

  useEffect(() => {
    if (!selectedId || !user) return;
    loadMessages(selectedId).catch(() => {});
    socket?.emit('conversation:join', { conversationId: selectedId });
  }, [selectedId, user, socket, loadMessages]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedId || !body.trim()) return;
    setError(null);
    try {
      const sent = await apiFetch<ChatMessage>(
        `/conversations/${selectedId}/messages`,
        {
          method: 'POST',
          body: JSON.stringify({ body: body.trim() }),
        },
      );
      setBody('');
      setMessages((prev) =>
        prev.some((m) => m.id === sent.id) ? prev : [...prev, sent],
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send message');
    }
  };

  const handleReport = async (messageId: string) => {
    const reason = window.prompt('Describe why you are reporting this message:');
    if (!reason || reason.trim().length < 5) return;
    await apiFetch(`/messages/${messageId}/report`, {
      method: 'POST',
      body: JSON.stringify({ reason: reason.trim() }),
    });
    alert('Message reported for admin moderation review.');
  };

  const handleToggleBlock = async (conv: ConversationSummary) => {
    await apiFetch(`/conversations/${conv.id}/block`, {
      method: 'POST',
      body: JSON.stringify({ blocked: !conv.isBlocked }),
    });
    loadConversations();
  };

  if (!authLoading && !user) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 text-center">
        <Link href="/login" className="nm-btn-primary">Sign in to view messages</Link>
      </div>
    );
  }

  const activeConv = conversations.find((c) => c.id === selectedId);

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <h1 className="text-2xl font-bold text-slate-950">Messages</h1>
      <p className="mt-1 text-xs text-slate-600">
        Direct NestMate messaging between applicants and owners. Personal phone/email remain protected by default.
      </p>

      <div className="mt-6 grid gap-5 lg:grid-cols-12">
        <aside className="nm-card divide-y divide-slate-100 overflow-hidden lg:col-span-4">
          {conversations.length === 0 ? (
            <div className="p-6 text-xs text-slate-500">
              No conversations yet. Start a chat from any approved property page.
            </div>
          ) : (
            conversations.map((c) => {
              const other = c.participants.find((p) => p.userId !== user?.id);
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSelectedId(c.id)}
                  className={`w-full p-4 text-left transition hover:bg-stone-50 ${
                    selectedId === c.id ? 'bg-indigo-50/60' : ''
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-slate-900">
                      {other?.fullName || 'Participant'}
                    </span>
                    {c.unread && (
                      <span className="h-2 w-2 rounded-full bg-indigo-600" />
                    )}
                  </div>
                  <p className="text-xs text-indigo-700">{c.property.title}</p>
                  {c.lastMessage && (
                    <p className="mt-1 line-clamp-1 text-xs text-slate-500">
                      {c.lastMessage.body}
                    </p>
                  )}
                </button>
              );
            })
          )}
        </aside>

        <section className="nm-card flex h-[540px] flex-col lg:col-span-8">
          {activeConv ? (
            <>
              <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    {activeConv.property.title}
                  </h2>
                  <p className="text-xs text-slate-500">
                    {activeConv.property.locality}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleToggleBlock(activeConv)}
                  className="nm-btn-secondary py-1.5 text-xs"
                >
                  <ShieldBan className="h-3.5 w-3.5" />
                  {activeConv.isBlocked ? 'Unblock Chat' : 'Block Chat'}
                </button>
              </div>

              <div className="flex-1 space-y-3 overflow-y-auto p-5">
                {messages.map((m) => {
                  const mine = m.senderId === user?.id;
                  return (
                    <div
                      key={m.id}
                      className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}
                    >
                      <div
                        className={`max-w-[78%] rounded-2xl px-4 py-2.5 text-sm ${
                          mine
                            ? 'bg-indigo-600 text-white'
                            : 'bg-stone-100 text-slate-900'
                        }`}
                      >
                        <p>{m.body}</p>
                      </div>
                      <div className="mt-1 flex items-center gap-2 text-[11px] text-slate-400">
                        <span>
                          {m.sender.fullName} ·{' '}
                          {new Date(m.createdAt).toLocaleTimeString()}
                        </span>
                        {!mine && (
                          <button
                            type="button"
                            onClick={() => handleReport(m.id)}
                            className="inline-flex items-center gap-0.5 text-slate-400 hover:text-rose-600"
                          >
                            <Flag className="h-3 w-3" />
                            Report
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {error && (
                <div className="mx-5 mb-2 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">
                  {error}
                </div>
              )}

              <form
                onSubmit={handleSend}
                className="flex gap-2 border-t border-slate-200 p-4"
              >
                <input
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder="Write a message..."
                  className="nm-input"
                />
                <button type="submit" className="nm-btn-primary shrink-0">
                  <Send className="h-4 w-4" />
                  Send
                </button>
              </form>
            </>
          ) : (
            <div className="flex flex-1 items-center justify-center text-sm text-slate-500">
              Select a conversation to view messages.
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

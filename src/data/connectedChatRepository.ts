import { API_BASE_URL } from '@/api/catalog';
import { operationRequest, operationSession, subscribeSession } from '@/api/operations';
import { reuseSnapshot } from '@/utils/stable-snapshot';
import type { User } from '@/types/user';
import type { ChatMessage, Conversation } from '@/types/chat';
import type { ChatActor } from './chatPolicy';
import { getChatBookingPhase } from './chatPolicy';
import type { ChatAccessResult } from './chatRepository';
type LiveConversation = Conversation & { bookingStatus: string; conversationStatus: string; bookingCode: string };
let conversations: LiveConversation[] = [], owner = '', error = '', loading: Promise<void> | null = null;
let readEpoch = 0, hasLoaded = false;
let watcher: { token: string; actor: ChatActor; clients: Set<() => boolean>; timer: ReturnType<typeof setInterval> } | undefined;
let ws: WebSocket | null = null;
let wsToken = '';
let realtimeConnected = false;
let hasConnectedOnce = false;
let reconnectAttempt = 0;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
let pingTimer: ReturnType<typeof setInterval> | null = null;
let activeRoomId: string | null = null;
const messageEpoch = new Map<string, number>();
const receiptThrough = new Map<string, number>();
const receiptsInFlight = new Map<string, Promise<void>>();
const emptyMessages: ChatMessage[] = [];
const messages = new Map<string, ChatMessage[]>(), listeners = new Set<() => void>();
function notify() { listeners.forEach(listener => { try { listener(); } catch { /* Role-scoped subscribers can unmount during logout. */ } }); }
function closeRealtime() {
  if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null; }
  if (pingTimer) { clearInterval(pingTimer); pingTimer = null; }
  const current = ws;
  ws = null;
  wsToken = '';
  realtimeConnected = false;
  hasConnectedOnce = false;
  reconnectAttempt = 0;
  if (current) {
    current.onopen = null;
    current.onmessage = null;
    current.onerror = null;
    current.onclose = null;
    try { current.close(); } catch { /* ignore */ }
  }
}
function wsChatUrl(token: string) {
  if (!API_BASE_URL) return '';
  const base = API_BASE_URL.replace(/^https:\/\//i, 'wss://').replace(/^http:\/\//i, 'ws://').replace(/\/+$/, '');
  return `${base}/api/v1/ws/chat?token=${encodeURIComponent(token)}`;
}
subscribeSession(() => { const active = operationSession(), id = active?.token || ''; if (id !== owner) { owner = id; conversations = []; messages.clear(); messageEpoch.clear(); receiptThrough.clear(); receiptsInFlight.clear(); readEpoch++; error = ''; hasLoaded = false; loading = null; activeRoomId = null; closeRealtime(); if (watcher) clearInterval(watcher.timer); watcher = undefined; notify(); } });
function assertActor(actor: ChatActor | null) { const session = operationSession(); if (!actor || !session || actor.userId !== session.userId || actor.participantId !== session.userId || actor.role !== session.profile.role) throw new Error('Vui lòng đăng nhập đúng tài khoản tham gia hội thoại.'); return session; }
export function getChatActor(user: User | null): ChatActor | null { return user && ['STAFF', 'CUSTOMER'].includes(user.role) ? { userId: user.id, participantId: user.id, role: user.role as ChatActor['role'], name: user.fullName, avatar: user.avatar } : null; }
export function createChatDraft(conversationId: string, actor: ChatActor, content: string): ChatMessage { return { id: 'message-' + Date.now() + '-' + Math.random().toString(36).slice(2), conversationId, senderId: actor.userId, senderType: actor.role, senderName: actor.name, senderAvatar: actor.avatar, contentType: 'TEXT', content, isRead: false, sentAt: new Date().toISOString() }; }
export const ChatRepository = {
  subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
  list() { return conversations; },
  getError() { return error; },
  getLoaded() { return hasLoaded; },
  isRealtimeConnected() { return realtimeConnected; },
  setActiveRoom(id: string | null) { activeRoomId = id; },
  ensureRealtime(actor: ChatActor, token: string) {
    if (typeof WebSocket === 'undefined' || !API_BASE_URL) return;
    if (ws && wsToken === token && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) return;
    closeRealtime();
    const url = wsChatUrl(token);
    if (!url) return;
    wsToken = token;
    const socket = new WebSocket(url);
    ws = socket;
    socket.onopen = () => {
      if (ws !== socket || operationSession()?.token !== token) { try { socket.close(); } catch { /* ignore */ } return; }
      const wasReconnect = hasConnectedOnce;
      hasConnectedOnce = true;
      realtimeConnected = true;
      reconnectAttempt = 0;
      if (pingTimer) clearInterval(pingTimer);
      pingTimer = setInterval(() => {
        if (ws === socket && socket.readyState === WebSocket.OPEN) {
          try { socket.send(JSON.stringify({ type: 'PING' })); } catch { /* ignore */ }
        }
      }, 25000);
      notify();
      if (wasReconnect) {
        void this.loadList(actor).catch(() => {});
        if (activeRoomId) void this.load(activeRoomId, actor).catch(() => {});
      }
    };
    socket.onmessage = (event) => {
      if (ws !== socket || operationSession()?.token !== token) return;
      try {
        const frame = JSON.parse(String(event.data || '{}')) as {
          type?: string;
          conversationId?: number | string;
          message?: Record<string, unknown>;
          throughMessageId?: number | string;
        };
        if (frame.type === 'MESSAGE_CREATED' && frame.conversationId != null && frame.message) {
          const convId = String(frame.conversationId);
          const conv = conversations.find(c => c.id === convId);
          if (!conv) {
            void this.loadList(actor).catch(() => {});
            return;
          }
          const raw = frame.message;
          const msgId = String(raw.id);
          const senderType = String(raw.senderType || 'CUSTOMER') as ChatMessage['senderType'];
          const incoming: ChatMessage = {
            id: msgId,
            conversationId: convId,
            senderId: raw.senderId == null ? '' : String(raw.senderId),
            senderType,
            senderName: senderType === 'SYSTEM' ? 'Hệ thống' : senderType === 'STAFF' ? conv.staffName : conv.customerName,
            senderAvatar: senderType === 'STAFF' ? conv.staffAvatar : conv.customerAvatar,
            contentType: (String(raw.contentType || 'TEXT') as ChatMessage['contentType']),
            content: String(raw.content || ''),
            isRead: Boolean(raw.isRead),
            sentAt: String(raw.sentAt || new Date().toISOString()),
            clientKey: raw.clientKey ? String(raw.clientKey) : undefined,
          };
          const previous = messages.get(convId) || emptyMessages;
          if (!previous.some(item => item.id === msgId)) {
            messages.set(convId, [...previous, incoming]);
          }
          const isOwn = senderType === actor.role;
          const isViewing = activeRoomId === convId;
          const unreadField = actor.role === 'CUSTOMER' ? 'unreadCountCustomer' : 'unreadCountStaff';
          conversations = conversations.map(item => {
            if (item.id !== convId) return item;
            const currentUnread = Number(item[unreadField] || 0);
            return {
              ...item,
              lastMessage: incoming.content,
              lastMessageTime: incoming.sentAt,
              [unreadField]: !isOwn && !isViewing ? currentUnread + 1 : currentUnread,
            };
          });
          notify();
          if (!isOwn && isViewing && !receiptsInFlight.has(convId)) {
            const throughMessageId = Number(msgId) || 0;
            if (throughMessageId > (receiptThrough.get(convId) || 0)) {
              const receipt = (async () => {
                try {
                  const result = await operationRequest<{ unreadCount: number }>('booking', '/conversations/' + convId + '/read', 'PATCH', { throughMessageId });
                  if (operationSession()?.token === token) {
                    receiptThrough.set(convId, Math.max(receiptThrough.get(convId) || 0, throughMessageId));
                    conversations = conversations.map(item => item.id !== convId ? item : { ...item, [unreadField]: result.unreadCount });
                    notify();
                  }
                } catch { /* ignore */ }
              })();
              receiptsInFlight.set(convId, receipt);
              void receipt.finally(() => { if (receiptsInFlight.get(convId) === receipt) receiptsInFlight.delete(convId); });
            }
          }
        } else if (frame.type === 'MESSAGES_READ' && frame.conversationId != null) {
          const convId = String(frame.conversationId);
          const through = Number(frame.throughMessageId || 0);
          const previous = messages.get(convId);
          if (previous && previous.length > 0 && through > 0) {
            let changed = false;
            const updated = previous.map(item => {
              if (!item.isRead && (Number(item.id) || 0) <= through) {
                changed = true;
                return { ...item, isRead: true };
              }
              return item;
            });
            if (changed) {
              messages.set(convId, updated);
              notify();
            }
          }
        }
      } catch { /* ignore malformed frames */ }
    };
    const scheduleReconnect = () => {
      if (ws !== socket) return;
      ws = null;
      realtimeConnected = false;
      if (pingTimer) { clearInterval(pingTimer); pingTimer = null; }
      notify();
      if (!watcher || watcher.token !== token || operationSession()?.token !== token) return;
      const delay = Math.min(10000, 1000 * Math.pow(2, reconnectAttempt));
      reconnectAttempt++;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      reconnectTimer = setTimeout(() => {
        reconnectTimer = null;
        if (watcher && watcher.token === token && operationSession()?.token === token) {
          this.ensureRealtime(actor, token);
        }
      }, delay);
    };
    socket.onerror = () => { try { socket.close(); } catch { /* ignore */ } };
    socket.onclose = scheduleReconnect;
  },
  watch(actor: ChatActor, visible: () => boolean) {
    const active = assertActor(actor);
    if (watcher?.token !== active.token) {
      if (watcher) clearInterval(watcher.timer);
      const clients = new Set<() => boolean>();
      watcher = { token: active.token, actor, clients, timer: setInterval(() => {
        if (!realtimeConnected && [...clients].some(isVisible => isVisible())) void this.loadList(actor).catch(() => {});
      }, 5000) };
    }
    const resource = watcher; resource.clients.add(visible);
    this.ensureRealtime(actor, active.token);
    if (visible()) void this.loadList(actor).catch(() => {});
    return () => {
      resource.clients.delete(visible);
      if (!resource.clients.size) {
        clearInterval(resource.timer);
        if (watcher === resource) { watcher = undefined; closeRealtime(); }
      }
    };
  },
  async loadList(actor: ChatActor | null) {
    const active = assertActor(actor); if (loading) return loading;
    const epoch = readEpoch;
    const task = (async () => { try {
      const data = await operationRequest<Record<string, unknown>[]>('booking', '/conversations');
      if (active.token !== operationSession()?.token || epoch !== readEpoch) return;
      const next=reuseSnapshot(conversations,data.map(item => ({ ...item, id: String(item.id), bookingId: String(item.bookingId), customerId: String(item.customerId), staffId: String(item.staffId) } as LiveConversation)));
      let cacheChanged = false;
      for (const [id, previous] of messages) {
        const conversation = next.find(item => item.id === id);
        const cutoff = actor?.role === 'CUSTOMER' ? Number(conversation?.customerDeletedThroughId || 0) : 0;
        const retained = conversation ? (cutoff > 0 ? previous.filter(item => Number(item.id) > cutoff) : previous) : [];
        if (!conversation || retained.length !== previous.length) {
          messageEpoch.set(id, (messageEpoch.get(id) || 0) + 1);
          if (conversation) messages.set(id, retained); else messages.delete(id);
          cacheChanged = true;
        }
      }
      const changed=next !== conversations || !!error || !hasLoaded || cacheChanged;
      conversations=next; error = ''; hasLoaded = true; if(changed) notify();
    } catch (cause) { if (active.token === operationSession()?.token) { error = cause instanceof Error ? cause.message : 'Chưa tải được hội thoại.'; notify(); } throw cause; } })();
    loading = task; try { await task; } finally { if (loading === task) loading = null; }
  },
  async deletePermanently(id: string, actor: ChatActor) {
    const active = assertActor(actor);
    if (actor.role !== 'CUSTOMER') throw new Error('Chỉ khách hàng được quản lý thùng rác này.');
    const conversation = conversations.find(item => item.id === id);
    if (!conversation?.customerTrashedAt) throw new Error('Chỉ được xóa vĩnh viễn hội thoại trong thùng rác.');
    await operationRequest('booking', '/conversations/' + id + '/trash', 'DELETE');
    if (active.token !== operationSession()?.token) throw new Error('Phiên đăng nhập đã thay đổi.');
    // Discard older in-flight list/message reads after the server confirms deletion.
    readEpoch++;
    messageEpoch.set(id, (messageEpoch.get(id) || 0) + 1);
    messages.delete(id); receiptThrough.delete(id);
    conversations = conversations.filter(item => item.id !== id);
    notify();
  },
  access(id: string | undefined, actor: ChatActor | null, snapshot: readonly Conversation[] = conversations): ChatAccessResult {
    if (!actor) return { kind: 'UNAUTHENTICATED', reason: 'Vui lòng đăng nhập.' };
    try { assertActor(actor); } catch { return { kind: 'FORBIDDEN', reason: 'Tài khoản không khớp hội thoại.' }; }
    const conversation = snapshot.find(c => c.id === id) as LiveConversation | undefined;
    if (!conversation) return { kind: 'NOT_FOUND', reason: error || 'Đang tải hoặc hội thoại không thuộc tài khoản này.' };
    return { kind: 'READY', conversation, bookingCode: conversation.bookingCode, phase: conversation.conversationStatus === 'CLOSED' ? 'CLOSED' : getChatBookingPhase(conversation.bookingStatus) };
  },
  resolveForBooking(id: string | undefined, actor: ChatActor | null, staffId?: string, snapshot: readonly Conversation[] = conversations) { const found = snapshot.find(c => c.bookingId === id && (!staffId || c.staffId === staffId)); return this.access(found?.id, actor, snapshot); },
  getMessages(id: string, actor: ChatActor) { if (this.access(id, actor).kind !== 'READY') throw new Error('Bạn không có quyền đọc hội thoại.'); return messages.get(id) || emptyMessages; },
  async load(id: string, actor: ChatActor, signal?: AbortSignal) {
    const active = assertActor(actor); const access = this.access(id, actor); if (access.kind !== 'READY') throw new Error(access.reason);
    const epoch = (messageEpoch.get(id) || 0) + 1;
    messageEpoch.set(id, epoch);
    const data = await operationRequest<Record<string, unknown>[]>('booking', '/conversations/' + id + '/messages', 'GET', undefined, signal);
    const list: ChatMessage[] = data.map(item => ({ ...item, id: String(item.id), conversationId: String(item.conversationId), senderId: item.senderId == null ? '' : String(item.senderId), senderName: item.senderType === 'SYSTEM' ? 'Hệ thống' : item.senderType === 'STAFF' ? access.conversation.staffName : access.conversation.customerName, senderAvatar: item.senderType === 'STAFF' ? access.conversation.staffAvatar : access.conversation.customerAvatar } as ChatMessage));
    if (active.token !== operationSession()?.token || signal?.aborted) return emptyMessages;
    if (messageEpoch.get(id) !== epoch) return messages.get(id) || emptyMessages;
    const previous = messages.get(id) || emptyMessages;
    const byId = new Map(previous.map(item => [item.id, item]));
    const next = reuseSnapshot(previous, list.map(item => reuseSnapshot(byId.get(item.id), item)!));
    if (next !== previous) { messages.set(id, next); notify(); }
    const throughMessageId = list.reduce((max, item) => Math.max(max, Number(item.id) || 0), 0);
    if (!receiptsInFlight.has(id) && list.some(item => item.senderType !== actor.role && !item.isRead && Number(item.id) > (receiptThrough.get(id) || 0))) {
      const receipt = (async () => { try {
      const result = await operationRequest<{ unreadCount: number }>('booking', '/conversations/' + id + '/read', 'PATCH', { throughMessageId }, signal);
      if (active.token === operationSession()?.token && !signal?.aborted) {
        receiptThrough.set(id, Math.max(receiptThrough.get(id) || 0, throughMessageId));
        readEpoch++;
        const field = actor.role === 'CUSTOMER' ? 'unreadCountCustomer' : 'unreadCountStaff';
        const updated = reuseSnapshot(conversations, conversations.map(item => item.id !== id ? item : { ...item, [field]: result.unreadCount }));
        if (updated !== conversations) { conversations = updated; notify(); }
      }
      } catch { /* Reading succeeded; retry the receipt on the next focused poll. */ } })();
      receiptsInFlight.set(id, receipt);
      void receipt.finally(() => { if (receiptsInFlight.get(id) === receipt) receiptsInFlight.delete(id); });
    }
    return messages.get(id) || next;
  },
  async send(id: string, actor: ChatActor, content: string, key: string, signal?: AbortSignal) {
    const active = assertActor(actor);
    if (this.access(id, actor).kind !== 'READY') throw new Error('Bạn không có quyền gửi tin trong hội thoại.');
    const saved = await operationRequest<{ id: number | string }>('booking', '/conversations/' + id + '/messages', 'POST', { content, clientKey: key }, signal);
    if (active.token !== operationSession()?.token) throw new Error('Phiên đăng nhập đã thay đổi.');
    if (!saved?.id) throw new Error('Backend chưa xác nhận lưu tin nhắn.');
    // The POST commits before returning its database ID. Refresh failure cannot undo that success.
    messageEpoch.set(id, (messageEpoch.get(id) || 0) + 1);
    readEpoch++;
    const previous = messages.get(id) || emptyMessages;
    if (!previous.some(item => item.id === String(saved.id))) {
      messages.set(id, [...previous, { ...createChatDraft(id, actor, content), id: String(saved.id), clientKey: key }]);
      conversations = conversations.map(item => item.id !== id ? item : { ...item, lastMessage: content, lastMessageTime: new Date().toISOString() });
      notify();
    }
    void this.loadList(actor).catch(() => {});
    return String(saved.id);
  },
};

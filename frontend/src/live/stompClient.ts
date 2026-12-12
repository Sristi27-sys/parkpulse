import { Client, ReconnectionTimeMode, type StompSubscription } from '@stomp/stompjs';
import type { SocketStatus } from '../connection/connectionSlice';

type Handler = (body: unknown) => void;

/**
 * One STOMP client for the whole app, over a native WebSocket. Heartbeats both ways; on a drop it
 * reconnects with exponential backoff (1 s, 2 s, 4 s ... up to 30 s) and re-subscribes every topic
 * that still has listeners, since STOMP subscriptions do not survive a reconnect.
 */
const handlers = new Map<string, Set<Handler>>();
const subscriptions = new Map<string, StompSubscription>();
let client: Client | null = null;

export function connectLive(url: string, onStatus: (status: SocketStatus) => void): void {
  if (client) return;
  onStatus('connecting');
  client = new Client({
    brokerURL: url,
    heartbeatIncoming: 10_000,
    heartbeatOutgoing: 10_000,
    reconnectDelay: 1_000,
    maxReconnectDelay: 30_000,
    reconnectTimeMode: ReconnectionTimeMode.EXPONENTIAL,
    onConnect: () => {
      subscriptions.clear();
      handlers.forEach((_, topic) => subscribeOnServer(topic));
      onStatus('connected');
    },
    onWebSocketClose: () => {
      subscriptions.clear();
      if (client?.active) onStatus('reconnecting');
    },
    onStompError: (frame) => console.warn('STOMP error', frame.headers.message),
  });
  client.activate();
}

export function disconnectLive(): void {
  const current = client;
  client = null;
  subscriptions.clear();
  void current?.deactivate();
}

/** Listen to a topic; subscribes on the server when the first listener arrives. Returns an unsubscribe. */
export function subscribeTopic(topic: string, handler: Handler): () => void {
  let set = handlers.get(topic);
  if (!set) {
    set = new Set();
    handlers.set(topic, set);
  }
  set.add(handler);
  if (client?.connected && !subscriptions.has(topic)) subscribeOnServer(topic);

  return () => {
    const current = handlers.get(topic);
    current?.delete(handler);
    if (current && current.size === 0) {
      handlers.delete(topic);
      subscriptions.get(topic)?.unsubscribe();
      subscriptions.delete(topic);
    }
  };
}

function subscribeOnServer(topic: string): void {
  if (!client) return;
  const subscription = client.subscribe(topic, (message) => {
    let body: unknown;
    try {
      body = JSON.parse(message.body);
    } catch {
      return;
    }
    handlers.get(topic)?.forEach((handler) => handler(body));
  });
  subscriptions.set(topic, subscription);
}

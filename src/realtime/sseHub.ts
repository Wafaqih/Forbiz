import type { Response } from 'express';

export interface SseTopicRegistration {
  internalTopic: string;
  clientTopic: string;
}

interface SseClient {
  id: number;
  res: Response;
  topicMap: Map<string, Set<string>>;
  heartbeat: ReturnType<typeof setInterval>;
  closed: boolean;
}

let nextClientId = 1;
const topicSubscribers = new Map<string, Set<SseClient>>();

function cleanupClient(client: SseClient): void {
  if (client.closed) return;
  client.closed = true;
  clearInterval(client.heartbeat);

  for (const internalTopic of client.topicMap.keys()) {
    const set = topicSubscribers.get(internalTopic);
    if (!set) continue;
    set.delete(client);
    if (set.size === 0) {
      topicSubscribers.delete(internalTopic);
    }
  }
  client.topicMap.clear();
}

function safeWrite(client: SseClient, chunk: string): boolean {
  if (client.closed || client.res.writableEnded || client.res.destroyed) {
    cleanupClient(client);
    return false;
  }
  try {
    client.res.write(chunk);
    return true;
  } catch {
    cleanupClient(client);
    return false;
  }
}

export function registerSseClient(
  res: Response,
  registrations: SseTopicRegistration[],
): () => void {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  const client: SseClient = {
    id: nextClientId++,
    res,
    topicMap: new Map(),
    closed: false,
    heartbeat: setInterval(() => {
      safeWrite(client, ': ping\n\n');
    }, 25_000),
  };

  for (const reg of registrations) {
    let clientTopics = client.topicMap.get(reg.internalTopic);
    if (!clientTopics) {
      clientTopics = new Set();
      client.topicMap.set(reg.internalTopic, clientTopics);
    }
    clientTopics.add(reg.clientTopic);

    let set = topicSubscribers.get(reg.internalTopic);
    if (!set) {
      set = new Set();
      topicSubscribers.set(reg.internalTopic, set);
    }
    set.add(client);
  }

  safeWrite(client, `retry: 2000\nevent: connected\ndata: {}\n\n`);

  const onClose = () => {
    cleanupClient(client);
  };

  res.on('close', onClose);
  res.on('error', onClose);

  return () => {
    res.off('close', onClose);
    res.off('error', onClose);
    cleanupClient(client);
  };
}

export function broadcastTopics(...internalTopics: string[]): void {
  const uniqueInternal = Array.from(
    new Set(internalTopics.filter((t) => typeof t === 'string' && t.length > 0)),
  );
  if (uniqueInternal.length === 0) return;

  const pendingPerClient = new Map<SseClient, Set<string>>();

  for (const internalTopic of uniqueInternal) {
    const subscribers = topicSubscribers.get(internalTopic);
    if (!subscribers || subscribers.size === 0) continue;

    for (const client of Array.from(subscribers)) {
      if (client.closed) {
        cleanupClient(client);
        continue;
      }
      const mappedClientTopics = client.topicMap.get(internalTopic);
      if (!mappedClientTopics) continue;

      let outTopics = pendingPerClient.get(client);
      if (!outTopics) {
        outTopics = new Set();
        pendingPerClient.set(client, outTopics);
      }
      for (const ct of mappedClientTopics) {
        outTopics.add(ct);
      }
    }
  }

  if (pendingPerClient.size === 0) return;

  const ts = Date.now();
  for (const [client, clientTopics] of pendingPerClient.entries()) {
    let frame = '';
    for (const topic of clientTopics) {
      frame += `event: topic\ndata: ${JSON.stringify({ topic, ts })}\n\n`;
    }
    if (frame) {
      safeWrite(client, frame);
    }
  }
}

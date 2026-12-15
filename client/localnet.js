// Lokaler Modus: Der Spielserver läuft direkt im Browser (nur Solo gegen Bots).
// Wird genutzt, wenn kein WebSocket-Server erreichbar ist (z. B. statisches Hosting).
export async function createLocalSocket(onMessage, onClose) {
  const { handleConnection } = await import('../server/hub.js');
  const handlers = { message: [], close: [] };
  const server = { readyState: 1, send: s => queueMicrotask(() => onMessage({ data: s })), on: (ev, fn) => { (handlers[ev] ||= []).push(fn); } };
  handleConnection(server);
  return {
    readyState: 1,
    send: s => { for (const f of handlers.message) f(s); },
    close() { this.readyState = 3; for (const f of handlers.close) f(); onClose && onClose(); },
  };
}

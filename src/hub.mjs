import { DurableObject } from "cloudflare:workers";
import { nowBody } from "./now.mjs";

// Everybody who watches the map or a court holds one WebSocket to this one object; a new score goes to all of them at once.
// The sockets hibernate: an idle object costs nothing, and pings are answered without waking it.
export class LiveHub extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }
  async fetch() {
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    try { server.send(JSON.stringify(await nowBody(this.env))); } catch { /* the database is away: the next change tells it */ }
    return new Response(null, { status: 101, webSocket: client });
  }
  // Something changed. Several changes within a quarter of a second go out as one.
  async changed() {
    if (!this.ctx.getWebSockets().length) return;
    if (this.waiting) return this.waiting;
    this.waiting = new Promise((ok) => setTimeout(ok, 250)).then(async () => {
      this.waiting = null;
      const text = JSON.stringify(await nowBody(this.env));
      for (const ws of this.ctx.getWebSockets()) { try { ws.send(text); } catch { /* gone */ } }
    });
    return this.waiting;
  }
  webSocketClose(ws, code) { try { ws.close(code === 1005 ? 1000 : code); } catch { /* already closed */ } }
}

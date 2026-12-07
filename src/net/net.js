// Peer-to-peer link for local multiplayer: WebRTC data channel with no servers.
// The handshake (offer/answer) is squeezed into a short code that fits a QR code,
// so two phones on the same Wi-Fi or hotspot can pair without internet.

const MAGIC = 'IRS1';
const b64 = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

// Keep only what's needed to rebuild a data-channel SDP.
export function encodeDesc(desc) {
  const sdp = desc.sdp;
  const get = (k) => (sdp.match(new RegExp('a=' + k + ':(.*)')) || [])[1]?.trim();
  const ufrag = get('ice-ufrag'), pwd = get('ice-pwd');
  const fp = get('fingerprint').split(' ')[1].split(':').map((h) => parseInt(h, 16));
  const cands = [];
  for (const line of sdp.split(/\r?\n/)) {
    const m = line.match(/^a=candidate:\S+ 1 (udp|UDP) \d+ (\S+) (\d+) typ (host|srflx)/);
    if (m && !cands.some((c) => c[1] === m[2] && c[2] === m[3])) cands.push([m[4] === 'host' ? 'h' : 's', m[2], m[3]]);
  }
  return [MAGIC, desc.type === 'offer' ? 'o' : 'a', ufrag, pwd, b64(fp), cands.map((c) => c.join(';')).join(',')].join('|');
}
export function decodeDesc(code) {
  const parts = code.trim().split('|');
  if (parts[0] !== MAGIC || parts.length < 6) throw new Error('Not an IRONSTRIDE pairing code');
  const [, kind, ufrag, pwd, fpb, candStr] = parts;
  const fp = [...unb64(fpb)].map((b) => b.toString(16).padStart(2, '0').toUpperCase()).join(':');
  const type = kind === 'o' ? 'offer' : 'answer';
  const cands = candStr ? candStr.split(',').map((c) => c.split(';')) : [];
  const lines = [
    'v=0', `o=- ${Math.floor(Math.random() * 1e15)} 2 IN IP4 127.0.0.1`, 's=-', 't=0 0', 'a=group:BUNDLE 0', 'a=msid-semantic: WMS',
    'm=application 9 UDP/DTLS/SCTP webrtc-datachannel', 'c=IN IP4 0.0.0.0',
    ...cands.map(([t, addr, port], i) => `a=candidate:${i + 1} 1 udp ${t === 'h' ? 2122260223 - i : 1686052607 - i} ${addr} ${port} typ ${t === 'h' ? 'host' : 'srflx'}${t === 's' ? ' raddr 0.0.0.0 rport 0' : ''} generation 0`),
    `a=ice-ufrag:${ufrag}`, `a=ice-pwd:${pwd}`, 'a=ice-options:trickle', `a=fingerprint:sha-256 ${fp}`,
    `a=setup:${type === 'offer' ? 'actpass' : 'active'}`, 'a=mid:0', 'a=sctp-port:5000', 'a=max-message-size:262144', '',
  ];
  return { type, sdp: lines.join('\r\n') };
}

const CHUNK = 12000;

export class Net extends EventTarget {
  constructor() {
    super();
    this.pc = null;
    this.ch = null;
    this.role = null;
    this.parts = new Map();
    this.open = false;
  }
  emit(type, detail) { this.dispatchEvent(new CustomEvent(type, { detail })); }
  makePC() {
    this.close();
    // No ICE servers: same-network host candidates only (works offline).
    const pc = new RTCPeerConnection({ iceServers: [] });
    pc.addEventListener('connectionstatechange', () => {
      this.emit('state', pc.connectionState);
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') this.dropped();
    });
    this.pc = pc;
    return pc;
  }
  async gathered(pc) {
    if (pc.iceGatheringState === 'complete') return;
    await new Promise((res) => {
      const t = setTimeout(res, 3500);
      pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') { clearTimeout(t); res(); } });
    });
  }
  // Host: returns the offer code to show as a QR
  async host() {
    this.role = 'host';
    const pc = this.makePC();
    this.bind(pc.createDataChannel('game', { ordered: true }));
    await pc.setLocalDescription(await pc.createOffer());
    await this.gathered(pc);
    return encodeDesc(pc.localDescription);
  }
  // Host: apply the guest's answer code
  async accept(code) {
    const d = decodeDesc(code);
    if (d.type !== 'answer') throw new Error('That is a host code. Scan the code shown on your opponent\'s phone after they joined.');
    await this.pc.setRemoteDescription(d);
  }
  // Guest: take the host's offer code, return our answer code
  async join(code) {
    const d = decodeDesc(code);
    if (d.type !== 'offer') throw new Error('That is a reply code. Scan the code on the hosting phone.');
    this.role = 'guest';
    const pc = this.makePC();
    pc.addEventListener('datachannel', (e) => this.bind(e.channel));
    await pc.setRemoteDescription(d);
    await pc.setLocalDescription(await pc.createAnswer());
    await this.gathered(pc);
    return encodeDesc(pc.localDescription);
  }
  bind(ch) {
    this.ch = ch;
    ch.addEventListener('open', () => { this.open = true; this.emit('open'); });
    ch.addEventListener('close', () => this.dropped());
    ch.addEventListener('message', (e) => this.receive(e.data));
  }
  dropped() {
    if (!this.open) return;
    this.open = false;
    this.emit('close');
  }
  send(obj) {
    if (!this.ch || this.ch.readyState !== 'open') return false;
    const s = JSON.stringify(obj);
    if (s.length <= CHUNK) { this.ch.send(s); return true; }
    const id = Math.random().toString(36).slice(2, 8);
    const n = Math.ceil(s.length / CHUNK);
    for (let i = 0; i < n; i++) this.ch.send(JSON.stringify({ t: '~', id, i, n, d: s.slice(i * CHUNK, (i + 1) * CHUNK) }));
    return true;
  }
  receive(raw) {
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    if (m.t === '~') {
      const p = this.parts.get(m.id) || [];
      p[m.i] = m.d;
      this.parts.set(m.id, p);
      if (p.filter((x) => x !== undefined).length === m.n) { this.parts.delete(m.id); this.receive(p.join('')); }
      return;
    }
    this.emit('message', m);
  }
  close() {
    try { this.ch?.close(); } catch { /* */ }
    try { this.pc?.close(); } catch { /* */ }
    this.ch = null; this.pc = null; this.open = false;
  }
}

// Datos de EJEMPLO de NextDNS. Solo se usan mientras el backend no tenga /api/dns (la interfaz lo avisa).
// Todo se guarda en memoria: no se envía nada a NextDNS ni se cambia nada en el router.
import { api } from "./api.js";

const now = () => Math.floor(Date.now() / 1000);
const rnd = (seed) => { let s = seed; return () => ((s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296); };

export const CATALOG = {
  blocklists: [
    { id: "nextdns-recommended", name: "NextDNS Ads & Trackers Blocklist", desc: "Publicidad y rastreadores, equilibrada" },
    { id: "oisd", name: "OISD", desc: "Lista muy mantenida contra publicidad y malware" },
    { id: "hagezi-pro", name: "HaGeZi Pro", desc: "Más agresiva que la recomendada" },
    { id: "adguard-dns-filter", name: "AdGuard DNS filter", desc: "Publicidad, rastreo y dominios maliciosos" },
  ],
  natives: [{ id: "apple", name: "Apple" }, { id: "windows", name: "Windows" }, { id: "samsung", name: "Samsung" }, { id: "xiaomi", name: "Xiaomi" }],
  services: ["tiktok", "youtube", "netflix", "instagram", "facebook", "snapchat", "twitch", "roblox", "fortnite", "whatsapp", "telegram", "discord"],
  categories: [["social-networks", "Redes sociales"], ["gambling", "Juegos de azar"], ["porn", "Contenido adulto"], ["dating", "Citas"], ["piracy", "Piratería"], ["games", "Videojuegos"], ["video-streaming", "Vídeo en streaming"]],
};
export const SECURITY_LABELS = {
  threatIntelligenceFeeds: ["Fuentes de inteligencia de amenazas", "Dominios identificados por feeds de amenazas"],
  aiThreatDetection: ["Detección de amenazas con IA", "Incluye homógrafos IDN y typosquatting"],
  cryptojacking: ["Protección contra cryptojacking", "Minería de criptomonedas"],
  dnsRebinding: ["Protección contra DNS rebinding", "Respuestas con direcciones de la red local"],
  nrd: ["Dominios recién registrados", "Muy usados en campañas de phishing"],
  newlyActiveDomains: ["Dominios recién activos", "Dominios nuevos o poco accedidos"],
  algorithmicallyGeneratedDomains: ["Dominios generados algorítmicamente", "Típicos de malware"],
  ddns: ["Nombres de DNS dinámico", "Pueden usarse para ocultar servidores"],
  freeHostingDomains: ["Subdominios de alojamiento gratuito", ""],
  tunnelingEndpoints: ["Puntos de túnel públicos", ""],
  dataDropServices: ["Servicios de intercambio de datos", "Vista previa"],
  residentialHosting: ["Alojamiento en conexiones residenciales", "Vista previa"],
  untrustedCertificates: ["Certificados de autoridades no fiables", ""],
  dnsPayloadDelivery: ["Entrega de carga útil por DNS", "Vista previa"],
  decentralizedWebGateways: ["Pasarelas de webs descentralizadas", ""],
  highRiskTlds: ["Dominios de primer nivel de alto riesgo", "Seleccionados automáticamente"],
  parking: ["Dominios aparcados", ""],
};

const S = {
  profiles: [
    { id: "c2ke6y", name: "Casa", role: "owner", net: true },
    { id: "7hn3qp", name: "Móvil y tablet", role: "owner", net: false },
  ],
  setup: { servers: ["45.90.28.0", "45.90.30.0"], ipv6: ["2a07:a8c0::", "2a07:a8c1::"], doh: "https://dns.nextdns.io/c2ke6y", linkedIp: { ip: null, ddns: null } },
  security: Object.fromEntries(Object.keys(SECURITY_LABELS).map((k) => [k, ["threatIntelligenceFeeds", "aiThreatDetection", "cryptojacking", "dnsRebinding", "algorithmicallyGeneratedDomains", "tunnelingEndpoints", "untrustedCertificates", "highRiskTlds", "parking"].includes(k)])),
  privacy: { blocklists: ["nextdns-recommended"], natives: ["apple", "windows"], disguisedTrackers: true, rotatingAdDomains: true, allowAffiliate: false },
  parental: {
    services: [{ id: "tiktok", active: true, recreation: false }, { id: "roblox", active: true, recreation: true }],
    categories: [{ id: "gambling", active: true, recreation: false }, { id: "social-networks", active: false, recreation: true }],
    safeSearch: false, youtubeRestrictedMode: false, blockBypass: true,
    recreation: { timezone: "Europe/Madrid", times: { saturday: { start: "09:00:00", end: "12:00:00" }, sunday: { start: "09:00:00", end: "12:00:00" } } },
  },
  logs: { enabled: true, retention: 604800, drop: { ip: false, domain: false }, location: "eu" },
  misc: { blockPage: true, cacheBoost: true, cnameFlattening: true, ecs: false, bav: false, web3: false, csam: true },
  deny: [{ id: "ads.example.com", active: true }, { id: "tracker.example.net", active: true }, { id: "tiktok.com", active: false }],
  allow: [{ id: "link.tienda.example", active: true }],
  rewrites: [{ id: "rw1", name: "nas.casa", type: "A", content: "192.168.1.10" }],
  access: [{ email: "ana@example.com", role: "viewer", pending: false }, { email: "luis@example.com", role: "editor", pending: true }],
};
const clone = (x) => structuredClone(x);

const DOMAINS = [["googleapis.com", 1], ["icloud.com", 1], ["apple.com", 1], ["netflix.com", 1], ["youtube.com", 1], ["whatsapp.net", 1], ["microsoft.com", 1], ["spotify.com", 1], ["cloudflare.com", 1], ["github.com", 1], ["amazonaws.com", 1], ["ntp.org", 1]];
const BLOCKED = [["doubleclick.net", "Lista de bloqueo"], ["google-analytics.com", "Lista de bloqueo"], ["graph.facebook.com", "Lista de bloqueo"], ["app-measurement.com", "Lista de bloqueo"], ["ads.example.com", "Bloqueados"], ["telemetry.example.org", "Rastreadores disfrazados"], ["xyzq-login-verify.top", "Inteligencia de amenazas"], ["ads.tiktok.com", "Servicio bloqueado"]];
const DEVICES = [
  { id: "8TD1G", name: "iPhone de casa", model: "iPhone 15", localIp: "192.168.1.40", queries: 1840, blocked: 236, profile: "7hn3qp" },
  { id: "K2M9X", name: "iPad del salón", model: "iPad Air", localIp: "192.168.1.41", queries: 912, blocked: 98, profile: "7hn3qp" },
  { id: "__UNIDENTIFIED__", name: null, model: null, localIp: null, queries: 9120, blocked: 1247, profile: "c2ke6y" },
];

export function randomQuery() {
  const r = Math.random();
  const blocked = r < 0.16;
  const dev = r < 0.3 ? DEVICES[Math.floor(Math.random() * 2)] : null;
  const [domain, reason] = blocked ? BLOCKED[Math.floor(Math.random() * BLOCKED.length)] : DOMAINS[Math.floor(Math.random() * DOMAINS.length)];
  return {
    timestamp: new Date().toISOString(), domain: (Math.random() < 0.5 ? "" : ["www.", "api.", "cdn.", "static."][Math.floor(Math.random() * 4)]) + domain,
    status: blocked ? "blocked" : "default", reasons: blocked ? [{ id: "blocklist", name: reason }] : [],
    device: dev ? { id: dev.id, name: dev.name } : null, protocol: dev ? "DNS-over-HTTPS" : "UDP", encrypted: !!dev,
  };
}

function series(hours) {
  const interval = hours <= 6 ? 300 : hours <= 24 ? 900 : hours <= 72 ? 3600 : 10800;
  const end = Math.floor(now() / interval) * interval, n = Math.ceil((hours * 3600) / interval);
  const times = [], total = [], blocked = [], rand = rnd(7 + hours);
  for (let i = n; i >= 0; i--) {
    const t = end - i * interval;
    const hr = new Date(t * 1000).getHours() + new Date(t * 1000).getMinutes() / 60;
    const day = 0.35 + 0.65 * Math.max(0, Math.sin(((hr - 6) / 18) * Math.PI));
    const v = Math.round((interval / 300) * (18 + 90 * day) * (0.7 + rand() * 0.6));
    times.push(t); total.push(v); blocked.push(Math.round(v * (0.1 + rand() * 0.08)));
  }
  return { times, total, blocked, interval };
}

async function health() {
  const [net, st] = await Promise.all([api("/api/network").catch(() => null), api("/api/status").catch(() => null)]);
  const wan = st?.wan?.ipv4 || null;
  S.setup.linkedIp.ip = wan; // en el ejemplo, la IP vinculada coincide con la pública
  const dhcp = net?.dhcp?.dns_servers || [];
  const same = dhcp.length && dhcp.every((d) => S.setup.servers.includes(d));
  const checks = [
    same
      ? { id: "dhcp", tone: "ok", title: "El router reparte los DNS de NextDNS", detail: dhcp.join(", ") }
      : { id: "dhcp", tone: "warn", title: "El router no reparte los DNS de NextDNS", detail: `Reparte ${dhcp.join(", ") || "ninguno"}; tu red no pasa por NextDNS.`, action: { label: "Usar NextDNS en toda la red", to: "dns/servidores" } },
    { id: "linked", tone: "ok", title: "La IP vinculada es tu IP pública", detail: wan || "—" },
    { id: "logs", tone: S.logs.enabled ? "ok" : "warn", title: S.logs.enabled ? "Los registros están activados" : "Los registros están desactivados", detail: S.logs.enabled ? "Retención de 7 días" : "Las analíticas estarán vacías.", ...(S.logs.enabled ? {} : { action: { label: "Activar registros", to: "dns/registros" } }) },
    { id: "enc", tone: "off", title: "Consultas cifradas: 23 %", detail: "Las del router por DHCP van sin cifrar; las de tu móvil y tablet sí." },
  ];
  return { profile: "Casa", checked_at: now(), checks };
}

const find = (arr, id) => arr.find((x) => x.id === id);
function setPath(obj, path, value) {
  const keys = path.split(".");
  const last = keys.pop();
  const t = keys.reduce((o, k) => o[k], obj);
  t[last] = value;
}

export async function handle(path, method, body) {
  await new Promise((r) => setTimeout(r, 120)); // latencia ficticia para ver los estados de carga
  const [p, qs] = path.split("?");
  const q = new URLSearchParams(qs || "");
  const route = p.replace(/^\/api\/dns\/?/, "");
  const parts = route.split("/").filter(Boolean);

  if (route === "logs") { // consultas en directo de ejemplo: 0–3 nuevas por llamada
    const n = Math.floor(Math.random() * 4), out = Array.from({ length: n }, () => randomQuery());
    return out.map((r) => ({ ...r, ts: Date.parse(r.timestamp) }));
  }
  if (route === "health") return health();
  if (route === "overview") {
    const s = series(24), tot = s.total.reduce((a, b) => a + b, 0), bl = s.blocked.reduce((a, b) => a + b, 0);
    return { profile: clone(S.profiles[0]), queries: tot, blocked: bl, blocked_pct: Math.round((bl / tot) * 1000) / 10, per_hour: Math.round(tot / 24), encrypted_pct: 23 };
  }
  if (route === "series") return series(Number(q.get("hours") || 24));
  if (route === "domains") return (q.get("kind") === "blocked"
    ? BLOCKED.map(([domain, reason], i) => ({ domain, reason, queries: 410 - i * 47 }))
    : DOMAINS.map(([domain], i) => ({ domain, queries: 2100 - i * 150 })));
  if (route === "devices") return clone(DEVICES);
  if (route === "profiles") return clone(S.profiles);
  if (route === "setup") { await health(); return clone(S.setup); }
  if (route === "access") return clone(S.access);
  if (route === "catalog") return clone(CATALOG);

  if (route === "settings") {
    if (method === "PATCH") { setPath(S, body.path, body.value); return { ok: true }; }
    return clone({ security: S.security, privacy: S.privacy, parental: S.parental, logs: S.logs, misc: S.misc });
  }
  if (parts[0] === "toggle") { // PUT /api/dns/toggle/{lista}/{item} {section, id, active}
    return { ok: true };
  }
  if (parts[0] === "lists") {
    const list = S[parts[1] === "allow" ? "allow" : "deny"];
    if (method === "GET") return clone(list);
    if (method === "POST") {
      const id = String(body.id || "").trim().toLowerCase();
      if (!id) throw Object.assign(new Error("Indica un dominio"), { status: 400 });
      if (find(list, id)) throw Object.assign(new Error("Ese dominio ya está en la lista"), { status: 200 });
      list.unshift({ id, active: true }); return { ok: true };
    }
    const item = find(list, decodeURIComponent(parts[2] || ""));
    if (!item) throw Object.assign(new Error("No existe esa entrada"), { status: 404 });
    if (method === "PATCH") { item.active = !!body.active; return { ok: true }; }
    if (method === "DELETE") { list.splice(list.indexOf(item), 1); return { ok: true }; }
  }
  if (parts[0] === "rewrites") {
    if (method === "GET") return clone(S.rewrites);
    if (method === "POST") {
      const name = String(body.name || "").trim().toLowerCase(), content = String(body.content || "").trim();
      if (!name || !content) throw Object.assign(new Error("Indica el nombre y la dirección"), { status: 400 });
      const type = /^\d+\.\d+\.\d+\.\d+$/.test(content) ? "A" : content.includes(":") ? "AAAA" : "CNAME";
      S.rewrites.unshift({ id: "rw" + Date.now(), name, type, content }); return { ok: true };
    }
    if (method === "DELETE") { S.rewrites = S.rewrites.filter((r) => r.id !== parts[1]); return { ok: true }; }
  }
  if (parts[0] === "parental") { // services | categories : POST añade, DELETE quita, PATCH cambia
    const arr = S.parental[parts[1]];
    if (method === "POST") { if (!find(arr, body.id)) arr.push({ id: body.id, active: true, recreation: false }); return { ok: true }; }
    const it = find(arr, parts[2]);
    if (method === "PATCH" && it) { Object.assign(it, body); return { ok: true }; }
    if (method === "DELETE") { S.parental[parts[1]] = arr.filter((x) => x.id !== parts[2]); return { ok: true }; }
  }
  if (route === "logs" && method === "DELETE") return { ok: true };
  throw Object.assign(new Error(`Ejemplo de NextDNS: ${method} ${route} no está simulado`), { status: 501 });
}

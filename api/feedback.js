// Feedback de los videos de ayuda de Tabbi: manitos (un voto por dispositivo y video) y comentarios.
// Guarda en Upstash Redis (Vercel Marketplace). La lectura completa pide la clave de administrador.
const crypto = require("crypto");
const URL_ = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const ADMIN_HASH = process.env.ADMIN_HASH || ""; // sha256 de la clave de administrador, en las variables de entorno de Vercel
const VOTES = "tabbi-help:votes";       // hash: "<vid>|<dispositivo>" -> "1" | "0"
const REPORTS = "tabbi-help:reports";   // lista de JSON, el más nuevo primero

async function redis(cmd) {
  const r = await fetch(URL_, { method: "POST", headers: { Authorization: "Bearer " + TOKEN, "Content-Type": "application/json" }, body: JSON.stringify(cmd) });
  const j = await r.json();
  if (j.error) throw new Error(j.error);
  return j.result;
}
const okId = s => /^[a-zA-Z0-9-]{8,64}$/.test(s);
const okVid = s => /^[a-z0-9-]{1,60}$/.test(s);
const txt = (s, n) => String(s || "").replace(/[\u0000-\u0008\u000b-\u001f]/g, "").trim().slice(0, n);
function isAdmin(req) {
  const k = String(req.headers["x-admin-key"] || "");
  if (!k) return false;
  const h = crypto.createHash("sha256").update(k).digest("hex");
  return h.length === ADMIN_HASH.length && crypto.timingSafeEqual(Buffer.from(h), Buffer.from(ADMIN_HASH));
}
function readBody(req) {
  if (req.body && typeof req.body === "object") return Promise.resolve(req.body);
  return new Promise(res => { let d = ""; req.on("data", c => { d += c; if (d.length > 8000) req.destroy(); }); req.on("end", () => { try { res(JSON.parse(d || "{}")); } catch (e) { res({}); } }); });
}
module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (!URL_ || !TOKEN) return res.status(503).json({ error: "db_not_connected" });
  try {
    const q = req.query || {};
    if (req.method === "GET") {
      if (q.admin) {
        if (!isAdmin(req)) return res.status(401).json({ error: "unauthorized" });
        const flat = (await redis(["HGETALL", VOTES])) || [];
        const votes = {};
        for (let i = 0; i < flat.length; i += 2) {
          const vid = flat[i].split("|")[0];
          const p = votes[vid] || (votes[vid] = { si: 0, no: 0 });
          flat[i + 1] === "1" ? p.si++ : p.no++;
        }
        const reports = ((await redis(["LRANGE", REPORTS, 0, 999])) || []).map(x => { try { const r = JSON.parse(x); delete r.id; return r; } catch (e) { return null; } }).filter(Boolean);
        return res.status(200).json({ votes, reports });
      }
      const id = String(q.id || ""), vid = String(q.vid || "");
      if (!okId(id) || !okVid(vid)) return res.status(200).json({ ok: null });
      const v = await redis(["HGET", VOTES, vid + "|" + id]);
      return res.status(200).json({ ok: v === null ? null : v === "1" });
    }
    if (req.method === "POST") {
      const b = await readBody(req);
      const id = String(b.id || ""), vid = String(b.vid || "");
      if (!okId(id) || !okVid(vid)) return res.status(400).json({ error: "bad_request" });
      if (b.t === "vote") {
        if (b.ok === null) await redis(["HDEL", VOTES, vid + "|" + id]);
        else await redis(["HSET", VOTES, vid + "|" + id, b.ok ? "1" : "0"]);
        return res.status(200).json({ ok: true });
      }
      if (b.t === "report") {
        const r = { vid, title: txt(b.title, 120), tipo: txt(b.tipo, 80), min: txt(b.min, 8), msg: txt(b.msg, 1000), at: Date.now(), id };
        await redis(["LPUSH", REPORTS, JSON.stringify(r)]);
        await redis(["LTRIM", REPORTS, 0, 999]);
        return res.status(200).json({ ok: true });
      }
      return res.status(400).json({ error: "bad_request" });
    }
    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({ error: "method_not_allowed" });
  } catch (e) {
    return res.status(500).json({ error: "server_error" });
  }
};

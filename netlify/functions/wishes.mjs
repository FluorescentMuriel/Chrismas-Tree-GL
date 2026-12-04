import { getStore } from "@netlify/blobs";

export const config = { path: "/api/wishes" };

const TYPES = ["ball", "gift", "gem", "spark"];
const MAX_ORNAMENTS = 300;

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

async function handle(req) {
  const store = getStore("wishes");

  if (req.method === "GET") {
    const { blobs } = await store.list();
    const items = await Promise.all(blobs.map((b) => store.get(b.key, { type: "json" })));
    return json(items.filter(Boolean));
  }

  if (req.method === "POST") {
    let w;
    try { w = await req.json(); } catch { return json({ error: "Invalid JSON" }, 400); }

    const name = String(w.name ?? "").trim().slice(0, 24) || "Anonymous";
    const text = String(w.text ?? "").trim().slice(0, 100);
    if (!text) return json({ error: "Wish is empty" }, 400);
    if (!TYPES.includes(w.type)) return json({ error: "Bad ornament" }, 400);
    if (!/^#[0-9a-f]{6}$/i.test(String(w.color))) return json({ error: "Bad color" }, 400);
    const h = Number(w.h), a = Number(w.a);
    if (!(h >= 0 && h <= 1) || !(a >= 0 && a <= 6.4)) return json({ error: "Bad position" }, 400);

    const { blobs } = await store.list();
    if (blobs.length >= MAX_ORNAMENTS) return json({ error: "The tree is full" }, 429);

    const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    const item = { id, name, text, type: w.type, color: w.color, h, a, t: Date.now() };
    await store.setJSON(id, item);
    return json(item, 201);
  }

  return json({ error: "Method not allowed" }, 405);
}

export default async (req) => {
  try {
    return await handle(req);
  } catch (e) {
    console.error("wishes function error:", e);
    return json({ error: "Server error: " + (e && e.message ? e.message : String(e)) }, 500);
  }
};

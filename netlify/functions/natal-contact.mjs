import { getDatabase } from "@netlify/database";

const candles = new Set(["belem", "grande-alegria", "tesouros"]);

function clip(value, max) {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, max);
}

function phone(value) {
  const text = clip(value, 32);
  const digits = text.replace(/[^\d]/g, "").slice(0, 15);
  if (!digits) return "";
  return text.trim().startsWith("+") ? `+${digits}` : digits;
}

export default async (request) => {
  if (request.method !== "POST") {
    return new Response(null, { status: 405 });
  }

  let payload;
  try {
    payload = await request.json();
  } catch {
    return Response.json({ ok: false }, { status: 400 });
  }

  const name = clip(payload?.name, 80);
  const email = clip(payload?.email, 120).toLowerCase();
  const whatsapp = phone(payload?.whatsapp);
  const candle = candles.has(payload?.candle) ? payload.candle : null;

  if (!name && !email && !whatsapp) {
    return Response.json({ ok: true, stored: false });
  }

  try {
    const { sql } = getDatabase();
    await sql`
      INSERT INTO natal_contacts (name, email, whatsapp, candle)
      VALUES (${name || null}, ${email || null}, ${whatsapp || null}, ${candle})
    `;
    return Response.json({ ok: true, stored: true });
  } catch (error) {
    console.error("natal contact insert failed", error instanceof Error ? error.name : "error");
    return Response.json({ ok: false }, { status: 500 });
  }
};

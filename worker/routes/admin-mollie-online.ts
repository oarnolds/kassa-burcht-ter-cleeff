import { Hono } from "hono";
import { z } from "zod";
import { MOLLIE_KINDS } from "../../shared/mollie-export";
import { importOnline, onlineYear } from "../db/mollie-online";
import type { AppEnv } from "../env";

/** Beheer → Rapporten: "Online via Mollie". Mounted under /api/admin, behind the login. */
export const adminMollieOnline = new Hono<AppEnv>();

/** A year of a busy summer is about a thousand payments; more than this in one go is refused, not cut short. */
const MAX_ROWS = 10_000;

// Exactly what the page sends, nothing more: a row with any other field (a name, an account) is refused.
const row = z
  .object({
    id: z.string().regex(/^tr_[A-Za-z0-9]{1,40}$/),
    date: z.iso.date(),
    amountCents: z.number().int().min(0).max(10_000_000),
    refundedCents: z.number().int().min(0),
    kind: z.enum(MOLLIE_KINDS as [string, ...string[]]),
    tickets: z.number().int().min(0).max(1000).nullable(),
  })
  .strict()
  .refine((one) => one.refundedCents <= one.amountCents);
const importBody = z.object({ rows: z.array(row).min(1).max(MAX_ROWS) }).strict();

adminMollieOnline.get("/mollie-online", async (c) => {
  const year = Number(c.req.query("year"));
  if (!Number.isInteger(year) || year < 2000 || year > 2100) return c.json({ error: "invalid" }, 400);
  return c.json(await onlineYear(c.env.DB, year));
});

adminMollieOnline.post("/mollie-online/import", async (c) => {
  const body = importBody.safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ error: "invalid" }, 400);
  return c.json(await importOnline(c.env.DB, body.data.rows as Parameters<typeof importOnline>[1], new Date()));
});

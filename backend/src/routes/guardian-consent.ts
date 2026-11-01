import { Hono } from "hono";
import { DatabaseService } from "../services/supabase.ts";
import { rateLimiter } from "../middleware/rate-limiter.ts";
import { consentEvidence, consentEvents } from "../services/consent.ts";
import { GUARDIAN_LABELS, GUARDIAN_NOTICE } from "../../../shared/consent.ts";
export const guardianConsentRouter = new Hono<{ Bindings: Record<string, string> }>();
guardianConsentRouter.use("*", async (c,next) => { c.header("Cache-Control","no-store"); await next(); });
guardianConsentRouter.use("/*", rateLimiter({ limit: 20, windowSeconds: 60 }));
guardianConsentRouter.get("/:token", async c => {
 const member = await new DatabaseService(c.env).confirmations().guardianLookup(c.req.param("token"));
 return member ? c.json({ ...member, notice: GUARDIAN_NOTICE, labels: GUARDIAN_LABELS }) : c.json({ error: "Invalid, expired or used guardian link." },404);
});
guardianConsentRouter.post("/:token", async c => {
 const body:any = await c.req.json().catch(()=>null);
 if (!body || !/^\d{4}$/.test(body.verification || "") || body.guardian_consent_participation !== true) return c.json({error:"Guardian declaration and last four phone digits are required."},400);
 const db = new DatabaseService(c.env), hash = await (await import("../services/consent.ts")).sha256(c.req.param("token"));
 const p = (db as any).isLive ? (await (db as any).client.from("participants").select("*").eq("guardian_confirmation_token_hash",hash).maybeSingle()).data : (db as any).storage.participants.find((x:any)=>x.guardian_confirmation_token_hash===hash);
 if (!p || p.guardian_confirmation_status !== "pending" || p.guardian_attempts >= 5 || new Date(p.guardian_confirmation_expires_at) <= new Date()) return c.json({error:"Invalid, expired or used guardian link."},400);
 if (String(p.guardian_phone).replace(/\D/g,"").slice(-4) !== body.verification) { p.guardian_attempts=(p.guardian_attempts||0)+1; if ((db as any).isLive) await (db as any).client.from("participants").update({guardian_attempts:p.guardian_attempts}).eq("id",p.id); return c.json({error:p.guardian_attempts>=5?"Link locked. Ask the captain for a new link.":"Phone digits did not match."},400); }
 const evidence=await consentEvidence(c.req.raw.headers,c.env.CONSENT_HASH_SALT);
 await db.recordConsentEvents(consentEvents(`minor:${p.id}`,p.edition_slug,{ guardian_consent_participation:true, event_media:body.event_media===true } as any,"guardian_link",evidence,undefined,undefined).map((e:any)=>({...e,participant_id:p.id,given_by:"guardian",given_by_name:p.guardian_name})));
 const updates={guardian_confirmation_status:"confirmed",guardian_confirmed_at:new Date().toISOString(),guardian_confirmation_ip_hash:evidence.ip_hash,guardian_confirmation_token_hash:null};
 if((db as any).isLive) await (db as any).client.from("participants").update(updates).eq("id",p.id); else Object.assign(p,updates);
 return c.json({success:true});
});

import { handle, reply, readJson, requireMethod, text, HttpError } from '../_shared/http.ts'
import { requireRole } from '../_shared/supabaseAdmin.ts'

// deno-lint-ignore no-explicit-any
type Any = any
const CURRENCIES = ['NGN', 'USD', 'GBP', 'EUR']
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

const mail = (v: unknown) => {
  const s = text(v, 200)
  if (s && !EMAIL.test(s)) throw new HttpError(400, 'Invalid email address')
  return s || null
}
const link = (v: unknown) => {
  const s = text(v, 500)
  if (s && !/^https?:\/\//i.test(s)) throw new HttpError(400, 'Links must start with http:// or https://')
  return s || null
}

const CLEAN: Record<string, (v: Any) => Any> = {
  delivery_fees: (v) =>
    Object.fromEntries(
      CURRENCIES.filter((c) => v[c] !== '' && v[c] != null).map((c) => {
        const n = Number(v[c])
        if (!Number.isInteger(n) || n < 0 || n > 1e10)
          throw new HttpError(400, `${c} delivery fee is invalid`)
        return [c, n]
      })
    ),
  invoice: (v) => ({
    name: text(v.name, 120) || null,
    address: text(v.address, 300) || null,
    email: mail(v.email),
    phone: text(v.phone, 40) || null,
    website: link(v.website),
    logo_url: link(v.logo_url),
    footer_note: text(v.footer_note, 300) || null
  }),
  store: (v) => {
    const wa = text(v.whatsapp, 20).replace(/\D/g, '')
    if (wa && (wa.length < 8 || wa.length > 15))
      throw new HttpError(400, 'WhatsApp number must be 8-15 digits, with country code')
    return { whatsapp: wa || null, support_email: mail(v.support_email) }
  },
  payments: (v) => ({
    paystack_currencies: (Array.isArray(v.paystack_currencies) ? v.paystack_currencies : []).filter(
      (c: string) => CURRENCIES.includes(c)
    ),
    instructions: Object.fromEntries(
      CURRENCIES.map((c) => [c, text(v.instructions?.[c], 1500)]).filter(([, s]) => s)
    )
  })
}

const DEFAULTS: Record<string, Any> = {
  delivery_fees: { NGN: 500000 },
  invoice: {},
  store: {},
  payments: { paystack_currencies: ['NGN'], instructions: {} }
}

Deno.serve(
  handle(async (req, cors) => {
    requireMethod(req, 'GET', 'POST')
    const { user, db } = await requireRole(req, ['owner', 'admin'])

    if (req.method === 'GET') {
      const { data, error } = await db
        .from('shop_settings')
        .select('key,value')
        .in('key', Object.keys(CLEAN))
      if (error) {
        console.error(error)
        throw new HttpError(500, 'Could not load settings')
      }
      const rows = Object.fromEntries((data ?? []).map((r: Any) => [r.key, r.value]))
      const settings = Object.fromEntries(
        Object.keys(CLEAN).map((k) => [k, { ...DEFAULTS[k], ...(rows[k] ?? {}) }])
      )
      return reply(cors, { settings })
    }

    const b = await readJson(req)
    const key = text(b.key, 40)
    const clean = CLEAN[key]
    if (!clean) throw new HttpError(400, 'Unknown setting')
    const value = clean(b.value && typeof b.value === 'object' ? b.value : {})

    const { error } = await db.from('shop_settings').upsert({ key, value }, { onConflict: 'key' })
    if (error) {
      console.error(error)
      throw new HttpError(500, 'Could not save settings')
    }
    await db
      .from('audit_logs')
      .insert({
        actor_user_id: user.id,
        action: 'settings.updated',
        entity_type: 'settings',
        entity_id: null,
        metadata: { key }
      })
      .then(() => {}, console.error)

    return reply(cors, { key, value })
  })
)
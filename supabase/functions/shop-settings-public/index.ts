import { handle, reply, requireMethod } from '../_shared/http.ts'
import { getAdminClient } from '../_shared/supabaseAdmin.ts'

Deno.serve(
  handle(async (req, cors) => {
    requireMethod(req, 'GET')
    const { data } = await getAdminClient()
      .from('shop_settings')
      .select('key,value')
      .in('key', ['delivery_fees', 'store', 'payments'])
    // deno-lint-ignore no-explicit-any
    const m: Record<string, any> = Object.fromEntries((data ?? []).map((r) => [r.key, r.value]))
    return reply(cors, {
      delivery_fees: m.delivery_fees ?? { NGN: 500000 },
      whatsapp: m.store?.whatsapp ?? null,
      paystack_currencies: m.payments?.paystack_currencies ?? ['NGN']
    })
  })
)
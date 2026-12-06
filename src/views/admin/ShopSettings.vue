<script setup>
import { ref, reactive, computed, onMounted, onBeforeUnmount } from 'vue'
import MainLayout from '@/layouts/MainLayout.vue'
import { useAuthStore } from '@/stores/auth'
import { settingsApi, errMsg } from '@/services/shopSettings'
import '@/styles/dash-ui.css'

const CURS = ['NGN', 'USD', 'GBP', 'EUR']
const INVOICE_FIELDS = [
  ['name', 'Business name'],
  ['email', 'Email'],
  ['phone', 'Phone'],
  ['website', 'Website'],
  ['address', 'Address'],
  ['logo_url', 'Logo URL (PNG or JPEG only)'],
  ['footer_note', 'Footer note']
]

const auth = useAuthStore()
const canEdit = computed(() => ['owner', 'admin'].includes(auth.role ?? ''))
const loading = ref(true)
const error = ref('')
const saving = ref('')

const snack = reactive({ show: false, text: '', tone: '' })
let timer
const toast = (text, tone = '') => {
  Object.assign(snack, { show: true, text, tone })
  clearTimeout(timer)
  timer = setTimeout(() => (snack.show = false), 3500)
}

const toMajor = (k) => (k === '' || k == null ? '' : Number(k) / 100)
const toMinor = (v) => (v === '' || v == null ? '' : Math.round(Number(v) * 100))

const f = reactive({
  delivery_fees: {},
  invoice: {},
  store: {},
  payments: { paystack_currencies: [], instructions: {} }
})

async function load() {
  loading.value = true
  error.value = ''
  try {
    const { settings: s } = await settingsApi.get()
    f.delivery_fees = Object.fromEntries(CURS.map((c) => [c, toMajor(s.delivery_fees?.[c])]))
    f.invoice = Object.fromEntries(INVOICE_FIELDS.map(([k]) => [k, s.invoice?.[k] ?? '']))
    f.store = { whatsapp: s.store?.whatsapp ?? '', support_email: s.store?.support_email ?? '' }
    f.payments = {
      paystack_currencies: [...(s.payments?.paystack_currencies ?? [])],
      instructions: Object.fromEntries(CURS.map((c) => [c, s.payments?.instructions?.[c] ?? '']))
    }
  } catch (e) {
    error.value = errMsg(e)
  } finally {
    loading.value = false
  }
}

const payloads = {
  delivery_fees: () => Object.fromEntries(CURS.map((c) => [c, toMinor(f.delivery_fees[c])])),
  invoice: () => f.invoice,
  store: () => f.store,
  payments: () => f.payments
}

async function save(key) {
  saving.value = key
  try {
    await settingsApi.save(key, payloads[key]())
    toast('Settings saved')
  } catch (e) {
    toast(errMsg(e), 'red')
  } finally {
    saving.value = ''
  }
}

onMounted(load)
onBeforeUnmount(() => clearTimeout(timer))
</script>

<template>
  <MainLayout>
    <div class="dash p-4">
      <header class="mb-6">
        <h1 class="title">Shop settings</h1>
        <p class="muted mt-1">Delivery fees, payments, invoices and store contact details</p>
      </header>

      <div v-if="loading" class="grid gap-6 lg:grid-cols-2">
        <div v-for="n in 4" :key="n" class="card skeleton h-[260px]"></div>
      </div>

      <div v-else-if="error" class="card mx-auto max-w-md p-8 text-center">
        <h2 class="card-title">Couldn't load settings</h2>
        <p class="muted mt-1">{{ error }}</p>
        <button class="btn-primary mt-5" @click="load">Try again</button>
      </div>

      <template v-else>
        <p v-if="!canEdit" class="notice mb-4">You can view settings but only owners and admins can change them.</p>

        <div class="grid gap-6 lg:grid-cols-2">
          <!-- DELIVERY FEES -->
          <section class="card p-6">
            <div class="mb-4 flex items-start justify-between gap-3">
              <div>
                <h2 class="card-title">Delivery fees</h2>
                <p class="muted">Flat fee per currency, charged at checkout. Leave blank to stop shipping in that currency.</p>
              </div>
              <button class="btn-primary" :disabled="!canEdit || saving === 'delivery_fees'" @click="save('delivery_fees')">
                {{ saving === 'delivery_fees' ? 'Saving…' : 'Save' }}
              </button>
            </div>
            <div class="grid grid-cols-2 gap-3">
              <label v-for="c in CURS" :key="c" class="block space-y-1.5">
                <span class="cell-sub">{{ c }}</span>
                <input v-model="f.delivery_fees[c]" class="input" type="number" min="0" step="0.01" :disabled="!canEdit" />
              </label>
            </div>
            <p class="cell-sub mt-3">Enter normal amounts (for example 5000 for ₦5,000). NGN falls back to ₦5,000 if left blank.</p>
          </section>

          <!-- STORE CONTACT -->
          <section class="card p-6">
            <div class="mb-4 flex items-start justify-between gap-3">
              <div>
                <h2 class="card-title">Store contact</h2>
                <p class="muted">Where international customers are sent to complete payment.</p>
              </div>
              <button class="btn-primary" :disabled="!canEdit || saving === 'store'" @click="save('store')">
                {{ saving === 'store' ? 'Saving…' : 'Save' }}
              </button>
            </div>
            <div class="space-y-3">
              <label class="block space-y-1.5">
                <span class="cell-sub">Support WhatsApp number (digits with country code, e.g. 2348084903580)</span>
                <input v-model="f.store.whatsapp" class="input" inputmode="numeric" :disabled="!canEdit" />
              </label>
              <label class="block space-y-1.5">
                <span class="cell-sub">Support email</span>
                <input v-model="f.store.support_email" class="input" type="email" :disabled="!canEdit" />
              </label>
            </div>
          </section>

          <!-- PAYMENTS -->
          <section class="card p-6 lg:col-span-2">
            <div class="mb-4 flex items-start justify-between gap-3">
              <div>
                <h2 class="card-title">Payments</h2>
                <p class="muted">
                  Ticked currencies pay online with Paystack. Everything else becomes a WhatsApp order that you confirm with “Record payment”.
                </p>
              </div>
              <button class="btn-primary" :disabled="!canEdit || saving === 'payments'" @click="save('payments')">
                {{ saving === 'payments' ? 'Saving…' : 'Save' }}
              </button>
            </div>
            <div class="mb-5 flex flex-wrap gap-x-6 gap-y-2">
              <label v-for="c in CURS" :key="c" class="flex items-center gap-2 text-[13.5px]">
                <input v-model="f.payments.paystack_currencies" type="checkbox" :value="c" :disabled="!canEdit" class="h-4 w-4 accent-violet-600" />
                {{ c }} via Paystack
              </label>
            </div>
            <p class="cell-sub mb-2">Private bank instructions for manual payment (visible to admins only, handy to copy into WhatsApp)</p>
            <div class="grid gap-3 md:grid-cols-2">
              <label v-for="c in CURS.filter((x) => !f.payments.paystack_currencies.includes(x))" :key="c" class="block space-y-1.5">
                <span class="cell-sub">{{ c }} account details</span>
                <textarea v-model="f.payments.instructions[c]" rows="3" class="input" :disabled="!canEdit"></textarea>
              </label>
            </div>
          </section>

          <!-- INVOICE -->
          <section class="card p-6 lg:col-span-2">
            <div class="mb-4 flex items-start justify-between gap-3">
              <div>
                <h2 class="card-title">Invoice details</h2>
                <p class="muted">Shown on the invoice PDF and the customer copy.</p>
              </div>
              <button class="btn-primary" :disabled="!canEdit || saving === 'invoice'" @click="save('invoice')">
                {{ saving === 'invoice' ? 'Saving…' : 'Save' }}
              </button>
            </div>
            <div class="grid gap-3 md:grid-cols-2">
              <label v-for="[k, label] in INVOICE_FIELDS" :key="k" class="block space-y-1.5">
                <span class="cell-sub">{{ label }}</span>
                <input v-model="f.invoice[k]" class="input" :disabled="!canEdit" />
              </label>
            </div>
          </section>
        </div>
      </template>

      <Transition name="fade">
        <div v-if="snack.show" class="toast" :class="snack.tone && `toast-${snack.tone}`" role="status">
          {{ snack.text }}
        </div>
      </Transition>
    </div>
  </MainLayout>
</template>
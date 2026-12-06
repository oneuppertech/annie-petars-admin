<script setup>
import { ref, watch, inject, computed } from 'vue'

import { inventoryApi, errMsg, toKobo, toNaira, CURRENCIES } from '@/services/inventory'

import ImageManager from './ImageManager.vue'

import VariantEditor from './VariantEditor.vue'

const props = defineProps({
  modelValue: Boolean,

  productId: { type: String, default: null },

  collections: { type: Array, default: () => [] }
})

const emit = defineEmits(['update:modelValue', 'saved'])

const notify = inject('notify')

const blank = () => ({
  name: '',

  slug: '',

  sku: '',

  collection_id: null,

  product_type: 'ready_to_wear',

  status: 'draft',

  prices: Object.fromEntries(CURRENCIES.map((c) => [c, { price: null, compare: null }])),

  short_description: '',

  description: '',

  fabric: '',

  care_instructions: '',

  is_featured: false,

  is_new_arrival: false,

  is_customisable: false,

  allow_backorder: false,

  seo_title: '',

  seo_description: ''
})

const tab = ref('details')

const form = ref(blank())

const images = ref([]) // now holds images and videos (media_type)

const variants = ref([])

const loading = ref(false)

const saving = ref(false)

const filled = computed(() => CURRENCIES.filter((c) => Number(form.value.prices[c]?.price) > 0))
const baseCur = computed(() => (filled.value.includes('NGN') ? 'NGN' : filled.value[0] || 'NGN'))

watch(
  () => props.modelValue,

  async (open) => {
    if (!open) return

    tab.value = 'details'

    form.value = blank()

    images.value = []

    variants.value = []

    if (!props.productId) return

    loading.value = true

    try {
      const { product: p } = await inventoryApi.product(props.productId)

      const prices = blank().prices
      prices[p.currency || 'NGN'] = {
        price: toNaira(p.price_kobo),
        compare: p.compare_at_price_kobo != null ? toNaira(p.compare_at_price_kobo) : null
      }
      for (const [c, x] of Object.entries(p.prices || {}))
        if (prices[c])
          prices[c] = { price: toNaira(x.price), compare: x.compare ? toNaira(x.compare) : null }
      form.value = {
        ...blank(),
        ...Object.fromEntries(Object.entries(p).map(([k, v]) => [k, v ?? blank()[k] ?? null])),
        prices
      }
      images.value = p.product_images
      variants.value = p.product_variants
        .filter((v) => v.is_active)
        .map((v) => ({
          ...v,
          price: v.price_kobo != null ? toNaira(v.price_kobo) : '',
          prices: Object.fromEntries(
            Object.entries(v.prices || {}).map(([c, x]) => [c, toNaira(x)])
          )
        }))
    } catch (e) {
      notify(errMsg(e), 'error')

      close()
    } finally {
      loading.value = false
    }
  }
)

const close = () => emit('update:modelValue', false)

async function save() {
  if (!form.value.name.trim()) {
    tab.value = 'details'

    return notify('Product name is required', 'error')
  }

  const f = form.value
  if (!filled.value.length) {
    tab.value = 'details'
    return notify('Add a price in at least one currency', 'error')
  }
  const bad = filled.value.find(
    (c) => f.prices[c].compare && Number(f.prices[c].compare) <= Number(f.prices[c].price)
  )
  if (bad) {
    tab.value = 'details'
    return notify(`${bad}: original price must be higher than the selling price`, 'error')
  }
  const b = baseCur.value
  const cmp = (x) => (x?.compare ? toKobo(x.compare) : null)
  saving.value = true
  try {
    const res = await inventoryApi.act('save_product', {
      id: props.productId || undefined,
      product: {
        ...f,
        currency: b,
        price_kobo: toKobo(f.prices[b].price),
        compare_at_price_kobo: cmp(f.prices[b]),
        prices: Object.fromEntries(
          filled.value
            .filter((c) => c !== b)
            .map((c) => [c, { price: toKobo(f.prices[c].price), compare: cmp(f.prices[c]) }])
        )
      },
      images: images.value,
      variants: variants.value.map((v) => ({
        id: v.id,
        sku: v.sku,
        size: v.size,
        colour: v.colour,
        price_kobo: v.price === '' || v.price == null ? null : toKobo(v.price),
        prices: Object.fromEntries(
          filled.value
            .filter((c) => c !== b && v.prices?.[c] !== '' && v.prices?.[c] != null)
            .map((c) => [c, toKobo(v.prices[c])])
        ),
        stock_quantity: Number(v.stock_quantity) || 0,
        is_active: v.is_active !== false
      }))
    })

    notify(res.pending_approval ? 'Product submitted for approval' : 'Product saved')

    emit('saved')

    close()
  } catch (e) {
    notify(errMsg(e), 'error')
  } finally {
    saving.value = false
  }
}

async function remove() {
  if (!confirm('Delete this product permanently? This cannot be undone.')) return

  try {
    const res = await inventoryApi.act('delete_product', { id: props.productId })

    notify(res.pending_approval ? 'Deletion submitted for approval' : 'Product deleted')

    emit('saved')

    close()
  } catch (e) {
    notify(errMsg(e), 'error')
  }
}
</script>

<template>
  <v-dialog
    :model-value="modelValue"
    max-width="900"
    scrollable
    persistent
    @update:model-value="close"
  >
    <v-card>
      <v-card-title class="flex items-center justify-between">
        {{ productId ? 'Edit product' : 'New product' }}

        <v-btn icon="mdi-close" variant="text" @click="close" />
      </v-card-title>

      <v-tabs v-model="tab" class="border-b">
        <v-tab value="details">Details</v-tab>

        <v-tab value="images">Media ({{ images.length }})</v-tab>

        <v-tab value="variants">Variants & stock ({{ variants.length }})</v-tab>
      </v-tabs>

      <v-card-text style="min-height: 420px">
        <div v-if="loading" class="py-16 text-center text-gray-500">Loading…</div>

        <div v-else-if="tab === 'details'" class="grid gap-4 md:grid-cols-2">
          <v-text-field
            variant="outlined"
            color="primary"
            v-model="form.name"
            label="Name *"
            class="md:col-span-2"
            hide-details="auto"
          />

          <v-text-field
            variant="outlined"
            color="primary"
            v-model="form.slug"
            label="Slug (auto from name if empty)"
            hide-details
          />

          <v-text-field
            variant="outlined"
            color="primary"
            v-model="form.sku"
            label="SKU"
            hide-details
          />

          <v-select
            variant="outlined"
            color="primary"
            v-model="form.collection_id"
            label="Collection"
            clearable
            hide-details
            :items="collections.map((c) => ({ title: c.name, value: c.id }))"
          />

          <v-combobox
            variant="outlined"
            color="primary"
            v-model="form.product_type"
            label="Product type"
            hide-details
            :items="[
              'ready_to_wear',

              'occasion_wear',

              'bridal',

              'aso_ebi',

              'made_to_measure',

              'girl_child'
            ]"
          />

          <div class="md:col-span-2">
            <p class="mb-2 text-sm font-semibold">
              Prices (leave a currency blank to not sell in it)
            </p>
            <div
              v-for="c in CURRENCIES"
              :key="c"
              class="mb-2 grid grid-cols-[50px_1fr_1fr] items-center gap-2"
            >
              <span class="text-sm">{{ c }}</span>
              <v-text-field
                v-model.number="form.prices[c].price"
                label="Price"
                type="number"
                min="0"
                variant="outlined"
                density="compact"
                hide-details
              />
              <v-text-field
                v-model.number="form.prices[c].compare"
                label="Compare-at (optional)"
                type="number"
                min="0"
                variant="outlined"
                density="compact"
                hide-details
              />
            </div>
          </div>

          <v-select
            variant="outlined"
            color="primary"
            v-model="form.status"
            label="Status"
            hide-details
            :items="[
              { title: 'Draft', value: 'draft' },

              { title: 'Active (visible in shop)', value: 'active' },

              { title: 'Archived', value: 'archived' }
            ]"
          />

          <v-text-field
            variant="outlined"
            color="primary"
            v-model="form.fabric"
            label="Fabric"
            hide-details
          />

          <v-textarea
            variant="outlined"
            color="primary"
            v-model="form.short_description"
            label="Short description"
            rows="2"
            auto-grow
            class="md:col-span-2"
            hide-details
          />

          <v-textarea
            variant="outlined"
            color="primary"
            v-model="form.description"
            label="Description"
            rows="4"
            auto-grow
            class="md:col-span-2"
            hide-details
          />

          <v-textarea
            variant="outlined"
            color="primary"
            v-model="form.care_instructions"
            label="Care instructions"
            rows="2"
            auto-grow
            class="md:col-span-2"
            hide-details
          />

          <div class="flex flex-wrap gap-x-6 md:col-span-2">
            <v-switch
              v-model="form.is_featured"
              label="Featured"
              color="primary"
              hide-details
              density="compact"
            />

            <v-switch
              v-model="form.is_new_arrival"
              label="New arrival"
              color="primary"
              hide-details
              density="compact"
            />

            <v-switch
              v-model="form.is_customisable"
              label="Customisable"
              color="primary"
              hide-details
              density="compact"
            />

            <v-switch
              v-model="form.allow_backorder"
              label="Allow backorder"
              color="primary"
              hide-details
              density="compact"
            />
          </div>

          <v-text-field
            variant="outlined"
            color="primary"
            v-model="form.seo_title"
            label="SEO title"
            hide-details
          />

          <v-text-field
            variant="outlined"
            color="primary"
            v-model="form.seo_description"
            label="SEO description"
            hide-details
          />
        </div>

        <ImageManager v-else-if="tab === 'images'" v-model="images" />

        <VariantEditor v-else v-model="variants" :base-sku="form.sku" :base-cur="baseCur" :currencies="filled" />
      </v-card-text>

      <v-card-actions class="border-t px-6">
        <v-btn v-if="productId" color="error" variant="text" @click="remove">Delete</v-btn>

        <v-spacer />

        <v-btn variant="text" @click="close">Cancel</v-btn>

        <v-btn color="#FFC4A3" variant="flat" :loading="saving" @click="save">Save product</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

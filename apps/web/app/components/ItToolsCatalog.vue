<script setup lang="ts">
import { IT_CATEGORIES, IT_TOOLS } from '~/utils/it-tools'
import { IT_FRAME, itCategoryLabel } from '~/utils/it-tools/locale'

const { locale, prefix } = useLocale()
const frame = computed(() => IT_FRAME[locale.value])
useSeoMeta({ title: () => frame.value.seoTitle, description: () => frame.value.seoDesc })
const q = ref('')
const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd')
const filtered = computed(() => {
  const needle = norm(q.value.trim())
  return IT_TOOLS.filter(t => !needle || norm(`${t.name} ${t.desc} ${t.keywords} ${t.category} ${itCategoryLabel(t.category, locale.value)}`).includes(needle))
})
</script>

<template>
  <div class="space-y-6">
    <div class="flex flex-wrap items-center gap-3">
      <h1 class="text-2xl font-bold">{{ frame.title }}</h1>
      <span class="text-sm text-neutral-500">{{ frame.count(IT_TOOLS.length) }}</span>
      <input v-model="q" type="search" :placeholder="frame.search" class="ml-auto w-64 rounded-md border border-neutral-300 bg-transparent px-3 py-2 text-sm dark:border-neutral-700">
    </div>
    <section v-for="cat in IT_CATEGORIES" :key="cat">
      <template v-if="filtered.some(t => t.category === cat)">
        <h2 class="mb-2 text-lg font-semibold">{{ itCategoryLabel(cat, locale) }}</h2>
        <div class="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          <NuxtLink v-for="t in filtered.filter(x => x.category === cat)" :key="t.slug" :to="`${prefix}${t.link || `/cong-cu/${t.slug}`}`" class="rounded-lg border border-neutral-200 p-3 hover:border-teal-400 dark:border-neutral-800">
            <span class="font-medium">{{ t.name }}</span>
            <span class="mt-0.5 block text-sm text-neutral-500">{{ t.desc }}</span>
          </NuxtLink>
        </div>
      </template>
    </section>
    <p v-if="!filtered.length" class="text-sm text-neutral-500">{{ frame.notFound }}</p>
  </div>
</template>

<script setup lang="ts">
import { IT_CATEGORIES, IT_TOOLS } from '~/utils/it-tools'
useSeoMeta({ title: 'Công cụ IT online — DiffViet', description: 'Bộ công cụ IT chạy 100% tại trình duyệt: mã hoá, băm, chuyển đổi JSON/YAML/XML, mạng, QR, regex và nhiều hơn.' })
const q = ref('')
const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd')
const filtered = computed(() => {
  const needle = norm(q.value.trim())
  return IT_TOOLS.filter(t => !needle || norm(`${t.name} ${t.desc} ${t.keywords} ${t.category}`).includes(needle))
})
</script>

<template>
  <div class="space-y-6">
    <div class="flex flex-wrap items-center gap-3">
      <h1 class="text-2xl font-bold">Công cụ IT</h1>
      <span class="text-sm text-neutral-500">{{ IT_TOOLS.length }} công cụ · chạy tại trình duyệt</span>
      <input v-model="q" type="search" placeholder="Tìm công cụ…" class="ml-auto w-64 rounded-md border border-neutral-300 bg-transparent px-3 py-2 text-sm dark:border-neutral-700">
    </div>
    <section v-for="cat in IT_CATEGORIES" :key="cat">
      <template v-if="filtered.some(t => t.category === cat)">
        <h2 class="mb-2 text-lg font-semibold">{{ cat }}</h2>
        <div class="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          <NuxtLink v-for="t in filtered.filter(x => x.category === cat)" :key="t.slug" :to="t.link || `/cong-cu/${t.slug}`" class="rounded-lg border border-neutral-200 p-3 hover:border-teal-400 dark:border-neutral-800">
            <span class="font-medium">{{ t.name }}</span>
            <span class="mt-0.5 block text-sm text-neutral-500">{{ t.desc }}</span>
          </NuxtLink>
        </div>
      </template>
    </section>
    <p v-if="!filtered.length" class="text-sm text-neutral-500">Không tìm thấy công cụ khớp.</p>
  </div>
</template>

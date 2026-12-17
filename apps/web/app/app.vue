<script setup lang="ts">
const { t, prefix, locale } = useLocale()
const colorMode = useColorMode()
const route = useRoute()
const base = useRuntimeConfig().app.baseURL.replace(/\/$/, '')
// Same page in each locale (#73): vi at /, en at /en, zh at /zh.
const localeLinks = computed(() => ([
  { code: 'vi' as const, label: 'VI', to: localizedPath(route.path, 'vi') },
  { code: 'en' as const, label: 'EN', to: localizedPath(route.path, 'en') },
  { code: 'zh' as const, label: '中文', to: localizedPath(route.path, 'zh') },
]))
useHead({
  link: computed(() => [
    ...localeLinks.value.map(link => ({ rel: 'alternate' as const, hreflang: link.code, href: `${base}${link.to}` })),
    { rel: 'alternate' as const, hreflang: 'x-default', href: `${base}${localizedPath(route.path, 'vi')}` },
  ]),
})
</script>

<template>
  <UApp>
    <div class="min-h-screen bg-white text-neutral-900 dark:bg-neutral-950 dark:text-neutral-50">
      <header class="border-b border-neutral-200 dark:border-neutral-800">
        <div class="mx-auto flex max-w-7xl flex-wrap items-center gap-4 px-4 py-3">
          <NuxtLink :to="prefix || '/'" class="text-xl font-bold text-teal-700 dark:text-teal-300">
            DiffViet
          </NuxtLink>
          <span class="hidden text-sm text-neutral-500 md:inline">{{ t('tagline') }}</span>
          <nav class="ml-auto flex flex-wrap items-center gap-3 text-sm" :aria-label="t('tools')">
            <NuxtLink :to="`${prefix}/tools/text`" class="hover:underline">Text</NuxtLink>
            <NuxtLink :to="`${prefix}/tools/code`" class="hover:underline">Code</NuxtLink>
            <NuxtLink :to="`${prefix}/tools/json`" class="hover:underline">JSON</NuxtLink>
            <NuxtLink :to="`${prefix}/tools/csv`" class="hover:underline">CSV</NuxtLink>
            <NuxtLink :to="`${prefix}/merge`" class="hover:underline">{{ t('merge') }}</NuxtLink>
            <NuxtLink :to="`${prefix}/desktop/sync`" class="hover:underline">{{ t('desktop') }}</NuxtLink>
            <NuxtLink :to="`${prefix}/tools/github-diff`" class="hover:underline">{{ t('githubDiff') }}</NuxtLink>
            <NuxtLink :to="`${prefix}/team`" class="hover:underline">{{ t('team') }}</NuxtLink>
            <NuxtLink :to="`${prefix}/account`" class="hover:underline">{{ t('account') }}</NuxtLink>
            <NuxtLink :to="`${prefix}/about`" class="hover:underline">{{ t('about') }}</NuxtLink>
            <NuxtLink :to="`${prefix}/privacy`" class="hover:underline">{{ t('privacy') }}</NuxtLink>
            <span class="flex items-center gap-2" aria-label="Language">
              <NuxtLink
                v-for="link in localeLinks" :key="link.code" :to="link.to"
                class="hover:underline" :class="{ 'font-bold': locale === link.code }"
                :aria-current="locale === link.code ? 'true' : undefined"
              >
                {{ link.label }}
              </NuxtLink>
            </span>
            <UButton
              size="xs" variant="soft"
              :aria-label="colorMode.value === 'dark' ? 'Light mode' : 'Dark mode'"
              @click="colorMode.preference = colorMode.value === 'dark' ? 'light' : 'dark'"
            >
              {{ colorMode.value === 'dark' ? '☀' : '☾' }}
            </UButton>
          </nav>
        </div>
      </header>
      <main class="mx-auto max-w-7xl px-4 py-6">
        <NuxtPage />
      </main>
      <footer class="border-t border-neutral-200 py-6 text-sm text-neutral-500 dark:border-neutral-800">
        <div class="mx-auto flex max-w-7xl flex-wrap gap-4 px-4">
          <span>DiffViet 1.0.0 — {{ t('privacyLine') }}</span>
          <NuxtLink :to="`${prefix}/terms`" class="hover:underline">{{ t('terms') }}</NuxtLink>
          <NuxtLink :to="`${prefix}/privacy`" class="hover:underline">{{ t('privacy') }}</NuxtLink>
        </div>
      </footer>
    </div>
  </UApp>
</template>

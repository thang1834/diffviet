<script setup lang="ts">
const { t, prefix, locale } = useLocale()
const colorMode = useColorMode()
const route = useRoute()
// Folder sync is a desktop-app feature: only show its nav link inside Tauri.
const toolTabs = computed(() => [
  { slug: 'text', label: 'Text', match: ['text', 'code', 'json', 'yaml', 'xml', 'log', 'markdown'] },
  { slug: 'image', label: locale.value === 'vi' ? 'Ảnh' : locale.value === 'zh' ? '图片' : 'Images', match: ['image'] },
  { slug: 'pdf', label: locale.value === 'vi' ? 'Tài liệu' : locale.value === 'zh' ? '文档' : 'Documents', match: ['pdf', 'word', 'powerpoint'] },
  { slug: 'excel', label: 'Excel', match: ['excel', 'csv'] },
  { slug: 'folder', label: locale.value === 'vi' ? 'Thư mục' : locale.value === 'zh' ? '文件夹' : 'Folders', match: ['folder'] },
])
function isActiveTab(tab: { match: string[] }): boolean {
  const path = route.path.replace(/^\/(en|zh)(?=\/|$)/, '')
  if (path === '/' || path === '') return tab.match.includes('text')
  const slug = path.match(/^\/tools\/([^/]+)/)?.[1]
  return !!slug && tab.match.includes(slug)
}
const isDesktopApp = ref(false)
onMounted(() => { isDesktopApp.value = isDesktop() })
const siteUrl = useRuntimeConfig().public.siteUrl as string
// Same page in each locale (#73): vi at /, en at /en, zh at /zh.
const localeLinks = computed(() => ([
  { code: 'vi' as const, label: 'Tiếng Việt', to: localizedPath(route.path, 'vi') },
  { code: 'en' as const, label: 'English', to: localizedPath(route.path, 'en') },
  { code: 'zh' as const, label: '中文', to: localizedPath(route.path, 'zh') },
]))
function switchLocale(event: Event) {
  const code = (event.target as HTMLSelectElement).value
  const target = localeLinks.value.find(link => link.code === code)
  if (target) navigateTo(target.to)
}
// Canonical + og:url point at the live origin (Pages /diffviet/ by
// default, NUXT_PUBLIC_SITE_URL overrides) in trailing-slash form;
// hreflang alternates are absolute too. Noindex routes (account,
// admin, team, share) get neither canonical nor og:url.
const canonical = computed(() =>
  isNoindexPath(route.path) ? null : canonicalUrl(siteUrl, route.path))
useHead({
  link: computed(() => [
    ...(canonical.value ? [{ rel: 'canonical' as const, href: canonical.value }] : []),
    ...localeLinks.value.map(link => ({ rel: 'alternate' as const, hreflang: link.code, href: canonicalUrl(siteUrl, link.to) })),
    { rel: 'alternate' as const, hreflang: 'x-default', href: canonicalUrl(siteUrl, localizedPath(route.path, 'vi')) },
  ]),
  meta: computed(() => canonical.value
    ? [{ property: 'og:url', content: canonical.value }]
    : []),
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
          <nav class="flex flex-wrap items-center gap-1 text-sm" :aria-label="t('tools')">
            <NuxtLink
              v-for="tab in toolTabs" :key="tab.slug" :to="`${prefix}/tools/${tab.slug}`"
              class="rounded-md px-3 py-1.5 hover:bg-neutral-100 dark:hover:bg-neutral-800"
              :class="isActiveTab(tab) ? 'bg-teal-100 font-medium text-teal-800 dark:bg-teal-900 dark:text-teal-100' : ''"
            >{{ tab.label }}</NuxtLink>
            <NuxtLink v-if="isDesktopApp" :to="`${prefix}/desktop/sync`" class="rounded-md px-3 py-1.5 hover:bg-neutral-100 dark:hover:bg-neutral-800">{{ t('desktop') }}</NuxtLink>
          </nav>
          <nav class="ml-auto flex flex-wrap items-center gap-3 text-sm">
            <NuxtLink :to="`${prefix}/team`" class="hover:underline">{{ t('team') }}</NuxtLink>
            <NuxtLink :to="`${prefix}/account`" class="hover:underline">{{ t('account') }}</NuxtLink>
            <select
              :value="locale" aria-label="Language"
              class="rounded-md border border-neutral-300 bg-transparent px-2 py-1 dark:border-neutral-700 dark:bg-neutral-950"
              @change="switchLocale"
            >
              <option v-for="link in localeLinks" :key="link.code" :value="link.code">{{ link.label }}</option>
            </select>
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
        </div>
      </footer>
    </div>
  </UApp>
</template>

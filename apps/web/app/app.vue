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
            <NuxtLink :to="`${prefix}/cong-cu`" class="rounded-md px-3 py-1.5 hover:bg-neutral-100 dark:hover:bg-neutral-800" :class="route.path.includes('/cong-cu') ? 'bg-teal-100 font-medium text-teal-800 dark:bg-teal-900 dark:text-teal-100' : ''">{{ locale === 'vi' ? 'Công cụ' : locale === 'zh' ? '工具' : 'Tools' }}</NuxtLink>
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
              <svg v-if="colorMode.value === 'dark'" xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 18C8.68629 18 6 15.3137 6 12C6 8.68629 8.68629 6 12 6C15.3137 6 18 8.68629 18 12C18 15.3137 15.3137 18 12 18ZM12 16C14.2091 16 16 14.2091 16 12C16 9.79086 14.2091 8 12 8C9.79086 8 8 9.79086 8 12C8 14.2091 9.79086 16 12 16ZM11 1H13V4H11V1ZM11 20H13V23H11V20ZM3.51472 4.92893L4.92893 3.51472L7.05025 5.63604L5.63604 7.05025L3.51472 4.92893ZM16.9497 18.364L18.364 16.9497L20.4853 19.0711L19.0711 20.4853L16.9497 18.364ZM19.0711 3.51472L20.4853 4.92893L18.364 7.05025L16.9497 5.63604L19.0711 3.51472ZM5.63604 16.9497L7.05025 18.364L4.92893 20.4853L3.51472 19.0711L5.63604 16.9497ZM23 11V13H20V11H23ZM4 11V13H1V11H4Z"/></svg>
              <svg v-else xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M10 7C10 10.866 13.134 14 17 14C18.9584 14 20.729 13.1957 21.9995 11.8995C22 11.933 22 11.9665 22 12C22 17.5228 17.5228 22 12 22C6.47715 22 2 17.5228 2 12C2 6.47715 6.47715 2 12 2C12.0335 2 12.067 2 12.1005 2.00049C10.8043 3.27098 10 5.04157 10 7ZM4 12C4 16.4183 7.58172 20 12 20C15.0583 20 17.7158 18.2839 19.062 15.7621C18.3945 15.9187 17.7035 16 17 16C12.0294 16 8 11.9706 8 7C8 6.29648 8.08133 5.60547 8.2379 4.938C5.71611 6.28423 4 8.9417 4 12Z"/></svg>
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

<script setup lang="ts">
const props = defineProps<{ kind: 'about' | 'privacy' | 'terms' }>()
const { locale } = useLocale()

const content = {
  about: {
    vi: {
      title: 'Giới thiệu DiffViet',
      paragraphs: [
        'DiffViet là công cụ so sánh khác biệt (diff) đa định dạng, ưu tiên riêng tư và tiếng Việt. Giai đoạn hiện tại (1.0.0, GĐ0+GĐ1) tập trung vào so sánh text/code đầy đủ ngay trong trình duyệt: hai cột/một cột, độ chính xác dòng/từ/ký tự, bỏ qua khoảng trắng, hoa/thường và dấu tiếng Việt, merge từng khối, xuất patch/HTML, lịch sử cục bộ và dùng offline như PWA.',
        'Lộ trình tiếp theo: định dạng JSON/YAML/CSV/Excel/PDF/Word/ảnh/thư mục vẫn xử lý phía client (GĐ2), tài khoản và share link mã hoá (GĐ3), team/API (GĐ4), desktop offline (GĐ5).',
        'DiffViet là sản phẩm độc lập, clean-room: không sao chép giao diện, nội dung hay mã nguồn của bất kỳ công cụ so sánh nào đang vận hành.',
      ],
    },
    en: {
      title: 'About DiffViet',
      paragraphs: [
        'DiffViet is a privacy-first, Vietnamese-friendly multi-format diff tool. The current release (1.0.0, phases 0+1) focuses on complete text/code comparison in the browser: side-by-side/unified views, line/word/character granularity, whitespace/case/diacritic-insensitive options, per-block merge, patch/HTML export, local history and offline PWA use.',
        'Next phases add JSON/YAML/CSV/Excel/PDF/Word/image/folder formats, still client-side (phase 2), accounts and encrypted share links (phase 3), team/API (phase 4) and an offline desktop app (phase 5).',
        'DiffViet is an independent clean-room product: it does not copy the interface, content or code of any existing diff tool.',
      ],
    },
  },
  privacy: {
    vi: {
      title: 'Chính sách riêng tư (khung)',
      paragraphs: [
        'Nội dung bạn so sánh được xử lý hoàn toàn trong trình duyệt trên thiết bị của bạn. DiffViet ở giai đoạn này không có máy chủ nhận nội dung, không yêu cầu tài khoản và không gắn analytics bên thứ ba.',
        'Lịch sử diff và profile cài đặt chỉ lưu trong IndexedDB/localStorage trên thiết bị của bạn; bạn xoá được từng mục hoặc toàn bộ bất cứ lúc nào. Link chia sẻ đặt nội dung trong phần fragment của URL — trình duyệt không gửi fragment lên máy chủ — nhưng ai có link đều đọc được nội dung, hãy cân nhắc trước khi gửi.',
        'Đây là văn bản khung trung thực về hành vi kỹ thuật hiện tại, chưa phải văn bản pháp lý cuối cùng; bản chính thức sẽ được cập nhật trước khi mở tài khoản/thanh toán (GĐ3).',
      ],
    },
    en: {
      title: 'Privacy policy (framework)',
      paragraphs: [
        'Content you compare is processed entirely in your browser on your device. At this stage DiffViet has no server receiving your content, requires no account and embeds no third-party analytics.',
        'Diff history and settings profiles live only in IndexedDB/localStorage on your device and can be deleted at any time. Share links place content in the URL fragment — browsers never send fragments to servers — but anyone holding the link can read it, so share carefully.',
        'This is an honest framework describing current technical behaviour, not final legal text; the official version will be published before accounts/billing launch (phase 3).',
      ],
    },
  },
  terms: {
    vi: {
      title: 'Điều khoản sử dụng (khung)',
      paragraphs: [
        'DiffViet được cung cấp ở trạng thái hiện có cho mục đích so sánh nội dung của chính bạn. Bạn chịu trách nhiệm về nội dung mình đưa vào công cụ và về việc chia sẻ link/kết quả xuất ra.',
        'Vì xử lý diễn ra trên thiết bị của bạn, DiffViet không lưu trữ, không kiểm duyệt và không thể khôi phục nội dung bạn đã xoá khỏi lịch sử cục bộ.',
        'Đây là điều khoản khung cho giai đoạn chưa có tài khoản/thanh toán; điều khoản chính thức (bao gồm gói trả phí, giới hạn sử dụng và trách nhiệm pháp lý) sẽ được công bố và cần bạn đồng ý trước khi các tính năng đó ra mắt.',
      ],
    },
    en: {
      title: 'Terms of use (framework)',
      paragraphs: [
        'DiffViet is provided as-is for comparing your own content. You are responsible for what you put into the tool and for any links or exports you share.',
        'Because processing happens on your device, DiffViet does not store, moderate or recover content you delete from local history.',
        'These are framework terms for the pre-account/pre-billing stage; official terms (paid plans, usage limits, liability) will be published for your acceptance before those features launch.',
      ],
    },
  },
} as const

// zh falls back to the English info pages until translated (#73).
const page = computed(() => content[props.kind][locale.value === 'zh' ? 'en' : locale.value])
const seoTitle = computed(() => `${page.value.title} — DiffViet`)
const seoDescription = computed(() => page.value.paragraphs[0])
useSeoMeta({
  title: seoTitle,
  description: seoDescription,
  ogTitle: seoTitle,
  ogDescription: seoDescription,
  twitterTitle: seoTitle,
  twitterDescription: seoDescription,
})
useHead({ htmlAttrs: { lang: locale.value } })
</script>

<template>
  <article class="mx-auto max-w-3xl space-y-4">
    <h1 class="text-3xl font-bold">{{ page.title }}</h1>
    <p v-for="paragraph in page.paragraphs" :key="paragraph" class="leading-7 text-neutral-700 dark:text-neutral-200">
      {{ paragraph }}
    </p>
  </article>
</template>

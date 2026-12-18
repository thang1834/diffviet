<script setup lang="ts">
import type { ItTool, ToolResult } from '~/utils/it-tools'
import { IT_FRAME } from '~/utils/it-tools/locale'

const { locale } = useLocale()
const frame = computed(() => IT_FRAME[locale.value])

const props = defineProps<{ tool: ItTool }>()
const values = reactive<Record<string, string>>({})
for (const f of props.tool.fields) values[f.key] = f.default ?? (f.type === 'checkbox' ? 'false' : f.options?.[0]?.value ?? '')
const file = ref<File | null>(null)
const result = ref<ToolResult | null>(null)
const error = ref('')
const busy = ref(false)
const copied = ref(false)
const video = ref<HTMLVideoElement | null>(null)
let stream: MediaStream | null = null
let recorder: MediaRecorder | null = null
const chunks: Blob[] = []
const recording = ref(false)
const recordedUrl = ref('')

async function run() {
  if (!props.tool.compute) return
  busy.value = true; error.value = ''; copied.value = false
  try { result.value = await props.tool.compute({ ...values }, file.value) }
  catch (e) { error.value = e instanceof Error ? e.message : String(e); result.value = null }
  finally { busy.value = false }
}
async function copyOut() {
  if (!result.value?.output) return
  await navigator.clipboard.writeText(result.value.output); copied.value = true
}
function onFile(e: Event) { file.value = (e.target as HTMLInputElement).files?.[0] ?? null; run() }
async function startCamera() {
  error.value = ''
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true })
    if (video.value) { video.value.srcObject = stream; await video.value.play() }
    chunks.length = 0
    recorder = new MediaRecorder(stream)
    recorder.ondataavailable = e => { if (e.data.size) chunks.push(e.data) }
    recorder.onstop = () => { recordedUrl.value = URL.createObjectURL(new Blob(chunks, { type: recorder?.mimeType || 'video/webm' })) }
    recorder.start(); recording.value = true
  } catch (e) { error.value = frame.value.cameraError(e instanceof Error ? e.message : String(e)) }
}
function stopCamera() {
  recorder?.stop(); recording.value = false
  stream?.getTracks().forEach(t => t.stop()); stream = null
}
onBeforeUnmount(stopCamera)
onMounted(() => { if (props.tool.fields.length === 0 && props.tool.slug !== 'camera-recorder') run() })
</script>

<template>
  <div class="space-y-4">
    <div v-if="tool.slug === 'camera-recorder'" class="space-y-3">
      <video ref="video" class="max-h-[60vh] w-full rounded-lg bg-black" muted playsinline />
      <div class="flex gap-2">
        <button v-if="!recording" type="button" class="rounded-md bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700" @click="startCamera">{{ frame.cameraStart }}</button>
        <button v-else type="button" class="rounded-md bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700" @click="stopCamera">{{ frame.cameraStop }}</button>
        <a v-if="recordedUrl" :href="recordedUrl" download="diffviet-camera.webm" class="rounded-md border border-neutral-300 px-4 py-2 text-sm dark:border-neutral-700">{{ frame.cameraDownload }}</a>
      </div>
      <video v-if="recordedUrl" :src="recordedUrl" class="max-h-[40vh] w-full rounded-lg" controls />
    </div>
    <div v-else class="grid gap-3 sm:grid-cols-2">
      <label v-for="f in tool.fields" :key="f.key" class="block text-sm" :class="f.type === 'textarea' ? 'sm:col-span-2' : ''">
        <span class="mb-1 block font-medium">{{ f.label }}</span>
        <textarea v-if="f.type === 'textarea'" v-model="values[f.key]" rows="7" class="w-full rounded-md border border-neutral-300 bg-transparent p-2 font-mono text-sm dark:border-neutral-700" :placeholder="f.placeholder" @input="run" />
        <select v-else-if="f.type === 'select'" v-model="values[f.key]" class="w-full rounded-md border border-neutral-300 bg-transparent p-2 dark:border-neutral-700 dark:bg-neutral-950" @change="run">
          <option v-for="o in f.options" :key="o.value" :value="o.value">{{ o.label }}</option>
        </select>
        <input v-else-if="f.type === 'checkbox'" type="checkbox" :checked="values[f.key] === 'true'" class="h-5 w-5 accent-teal-600" @change="values[f.key] = ($event.target as HTMLInputElement).checked ? 'true' : 'false'; run()">
        <input v-else-if="f.type === 'file'" type="file" class="w-full rounded-md border border-neutral-300 p-2 dark:border-neutral-700" @change="onFile">
        <input v-else v-model="values[f.key]" :type="f.type" class="w-full rounded-md border border-neutral-300 bg-transparent p-2 dark:border-neutral-700" :placeholder="f.placeholder" @input="run">
      </label>
    </div>
    <div v-if="tool.slug !== 'camera-recorder'" class="flex items-center gap-2">
      <button type="button" class="rounded-md bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700 disabled:opacity-50" :disabled="busy" @click="run">{{ busy ? frame.busy : (locale === 'vi' ? (tool.actionLabel || frame.run) : frame.run) }}</button>
      <button v-if="result?.output" type="button" class="rounded-md border border-neutral-300 px-3 py-2 text-sm dark:border-neutral-700" @click="copyOut">{{ copied ? frame.copied : frame.copy }}</button>
      <a v-if="result?.download" :href="result.download.href" :download="result.download.name" class="rounded-md border border-neutral-300 px-3 py-2 text-sm dark:border-neutral-700">{{ frame.download(result.download.name) }}</a>
    </div>
    <p v-if="error" role="alert" class="rounded-md bg-red-50 p-3 text-sm text-red-800 dark:bg-red-950 dark:text-red-200">{{ error }}</p>
    <img v-if="result?.image" :src="result.image" :alt="frame.resultAlt" class="max-w-full rounded-lg border border-neutral-200 bg-white p-2 dark:border-neutral-800">
    <div v-if="result?.html" class="prose max-w-none rounded-lg border border-neutral-200 p-4 dark:border-neutral-800" v-html="result.html" />
    <pre v-if="result?.output" class="max-h-[60vh] overflow-auto whitespace-pre-wrap break-words rounded-lg bg-neutral-100 p-4 font-mono text-sm dark:bg-neutral-900">{{ result.output }}</pre>
  </div>
</template>

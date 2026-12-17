<script setup lang="ts">
import { TOOL_PAGES } from '../../../utils/tools'
const route = useRoute()
const tool = TOOL_PAGES.find(item => item.slug === route.params.slug)
if (!tool) throw createError({ statusCode: 404, statusMessage: 'Tool not found' })
</script>
<template><ToolLanding :tool="tool" /></template>

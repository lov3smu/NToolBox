import { onBeforeUnmount, ref, watch } from 'vue'

// 返回随 source 变化而延迟更新的只读 ref，用于预览防抖
export function debouncedRef(source, delay = 250) {
  const value = ref(source())
  let timer = null
  watch(
    source,
    (next) => {
      clearTimeout(timer)
      timer = setTimeout(() => {
        value.value = next
      }, delay)
    },
    { immediate: true }
  )
  onBeforeUnmount(() => clearTimeout(timer))
  return value
}

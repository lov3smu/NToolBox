import { ref } from 'vue'
import { defineStore } from 'pinia'

const COLLAPSED_KEY = 'sidebar_collapsed'

export const useAppStore = defineStore('app', () => {
  const collapsed = ref(localStorage.getItem(COLLAPSED_KEY) === '1')

  function toggleSidebar() {
    collapsed.value = !collapsed.value
    localStorage.setItem(COLLAPSED_KEY, collapsed.value ? '1' : '0')
  }

  return { collapsed, toggleSidebar }
})

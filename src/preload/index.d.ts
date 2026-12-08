export interface ElectronAPI {
  platform: string
  getPathForFile(_file: File): string
  [key: string]: any
}

declare global {
  interface Window {
    electronAPI?: ElectronAPI
  }
}

export {}

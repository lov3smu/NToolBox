import type { IpcDomainContract } from '../core.js'

export const domain: IpcDomainContract = {
  channels: {
    windowMinimize: 'window-minimize',
    windowToggleMaximize: 'window-toggle-maximize',
    windowIsMaximized: 'window-is-maximized',
    windowIsFullscreen: 'window-is-fullscreen',
    windowClose: 'window-close',
    reloadMenu: 'reload-menu',
    menuAction: 'menu-action',
    openExternal: 'open-external'
  },
  methods: [
    ['windowMinimize', false],
    ['windowToggleMaximize', false],
    ['windowIsMaximized', false],
    ['windowIsFullscreen', false],
    ['windowClose', false],
    ['reloadMenu', false],
    ['menuAction', false],
    ['openExternal', false]
  ],
  events: {
    settingsTab: 'settings-tab',
    settingsCloseRequested: 'settings-close-requested',
    showAbout: 'show-about',
    windowMaximized: 'window-maximized',
    windowFullscreen: 'window-fullscreen'
  },
  listeners: [
    ['onSettingsTab', 'settingsTab'],
    ['onSettingsCloseRequested', 'settingsCloseRequested'],
    ['onShowAbout', 'showAbout'],
    ['onWindowMaximized', 'windowMaximized'],
    ['onWindowFullscreen', 'windowFullscreen']
  ]
}

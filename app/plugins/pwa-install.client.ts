interface InstallPromptEvent extends Event {
  prompt(): Promise<unknown>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

export default defineNuxtPlugin(() => {
  const installEvent = shallowRef<InstallPromptEvent>()
  const legacyNavigator = navigator as Navigator & { standalone?: boolean }
  const displayMode = window.matchMedia('(display-mode: standalone)')
  const installed = ref(displayMode.matches || !!legacyNavigator.standalone)
  const appleMobile = /iPad|iPhone|iPod/.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    installEvent.value = event as InstallPromptEvent
  })
  window.addEventListener('appinstalled', () => {
    installed.value = true
    installEvent.value = undefined
  })
  displayMode.addEventListener('change', (event) => { installed.value = event.matches })

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', register, { once:true })
    if (document.readyState === 'complete') register()
  }

  function register() {
    void navigator.serviceWorker.register('/sw.js').catch((error: unknown) => {
      console.warn('Hall 7 service worker registration failed', error)
    })
  }

  async function install() {
    const event = installEvent.value
    if (!event) return
    installEvent.value = undefined
    await event.prompt()
    if ((await event.userChoice).outcome === 'accepted') installed.value = true
  }

  return { provide: { pwaInstall: {
    canPrompt:computed(() => !!installEvent.value), installed, appleMobile, install,
  } } }
})

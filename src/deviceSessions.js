import { supabase } from './supabase'

const DEVICE_KEY = 'polcord.device.id'

export function currentDeviceId() {
  let id = localStorage.getItem(DEVICE_KEY)
  if (!id) {
    id = crypto.randomUUID()
    localStorage.setItem(DEVICE_KEY, id)
  }
  return id
}

function deviceDetails() {
  const ua = navigator.userAgent
  const desktop = !!window.polcordDesktop?.isDesktop
  const platform = navigator.userAgentData?.platform || navigator.platform || 'Desconhecido'
  const mobile = navigator.userAgentData?.mobile || /Android|iPhone|iPad|Mobile/i.test(ua)
  const browser = desktop ? 'Aplicativo Vision X' : /Edg\//.test(ua) ? 'Microsoft Edge' : /OPR\//.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Google Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Navegador'
  return {
    device_name: desktop ? `Vision X para ${platform}` : `${browser} em ${platform}`,
    device_type: desktop ? 'desktop' : mobile ? 'mobile' : 'browser',
    platform: String(platform).slice(0, 80),
    browser,
  }
}

export function currentDeviceSummary() {
  const now = new Date().toISOString()
  return { device_id: currentDeviceId(), ...deviceDetails(), first_login_at: now, last_login_at: now, last_active_at: now }
}

export async function registerCurrentDevice(userId, login = false) {
  if (!supabase || !userId) return false
  const now = new Date().toISOString()
  const row = { user_id: userId, device_id: currentDeviceId(), ...deviceDetails(), last_active_at: now }
  if (login) row.last_login_at = now
  const { error } = await supabase.from('user_devices').upsert(row, { onConflict: 'user_id,device_id' })
  return !error
}

export async function listUserDevices(userId) {
  if (!supabase || !userId) return { data: [], error: null }
  return supabase.from('user_devices').select('*').eq('user_id', userId).order('last_active_at', { ascending: false })
}

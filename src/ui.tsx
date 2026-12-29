import * as Dialog from '@radix-ui/react-dialog'
import { X, WifiOff } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { motion } from 'motion/react'
import '@fontsource-variable/inter/index.css'
import '@fontsource/ibm-plex-mono/latin-500.css'
import './base.css'

export const live = import.meta.env.MODE === 'localai'
// Adapted from the shadcn/ui dialog in Full Stack FastAPI Template.
export function Sheet({
  title,
  children,
  onClose,
  wide = false,
}: {
  title: string
  children: ReactNode
  onClose: () => void
  wide?: boolean
}) {
  return (
    <Dialog.Root
      open
      onOpenChange={(v) => {
        if (!v) onClose()
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay data-slot="dialog-overlay" className="shade" />
        <Dialog.Content
          data-slot="dialog-content"
          className={'sheet ' + (wide ? 'wide' : '')}
          aria-describedby={undefined}
        >
          <div className="sheethead">
            <Dialog.Title data-slot="dialog-title">{title}</Dialog.Title>
            <Dialog.Close data-slot="dialog-close" className="square" aria-label="关闭">
              <X size={18} />
            </Dialog.Close>
          </div>
          <motion.div
            className="sheetbody"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
          >
            {children}
          </motion.div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
export function Connectivity() {
  const [online, set] = useState(navigator.onLine)
  useEffect(() => {
    const check = () => set(navigator.onLine)
    window.addEventListener('online', check)
    window.addEventListener('offline', check)
    return () => {
      window.removeEventListener('online', check)
      window.removeEventListener('offline', check)
    }
  }, [])
  return !online ? (
    <div className="net-note" role="alert">
      <WifiOff size={16} />
      已离线 · {live ? '云端 AI 暂不可用，请检查网络' : '已加载的演示数据仍可使用'}
    </div>
  ) : null
}
export async function request<T>(path: string, body?: unknown, method?: string): Promise<T> {
  if (!live) throw new Error('公开演示不连接云端')
  const form = body instanceof FormData
  const res = await fetch('/api/' + path, {
    method: method ?? (body === undefined ? 'GET' : 'POST'),
    headers: form ? {} : { 'Content-Type': 'application/json' },
    body: form ? body : JSON.stringify(body),
    signal: AbortSignal.timeout(120000),
  })
  const data = await res.json().catch(() => null)
  if (!res.ok)
    throw new Error(typeof data?.detail === 'string' ? data.detail : '请求未完成，请检查服务后重试')
  return data
}
export function exportFile(name: string, text: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob(['\ufeff', text], { type: 'text/plain;charset=utf-8' }))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
export function loadState<T>(key: string, initial: T): T {
  try {
    const raw = localStorage.getItem(key)
    if (raw) return JSON.parse(raw)
  } catch {}
  return initial
}
export function saveState(key: string, data: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(data))
  } catch {}
}

import React from 'react'
import { Toaster } from 'react-hot-toast'
import { Header } from './Header'
import { Sidebar } from './Sidebar'

interface LayoutProps {
  children: React.ReactNode
}

export function Layout({ children }: LayoutProps) {
  return (
    <div className="min-h-screen" style={{ background: 'var(--bg-base)' }}>
      <Header />
      <Sidebar />
      {/* pt-16 = header height, pb-20 = mobile bottom bar, sm:pl-16 = sidebar width */}
      <main className="pt-16 pb-20 sm:pb-0 sm:pl-16">
        <div className="px-4 py-6 sm:px-6 lg:px-8 max-w-5xl">{children}</div>
      </main>
      <Toaster
        position="top-right"
        toastOptions={{
          style: {
            background: 'var(--bg-elevated)',
            color: 'var(--text-primary)',
            border: '1px solid var(--border)',
          },
        }}
      />
    </div>
  )
}

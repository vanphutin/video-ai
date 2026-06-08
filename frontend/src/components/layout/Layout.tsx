import React from 'react'
import { Toaster } from 'react-hot-toast'
import { useLocation } from 'react-router-dom'
import { Header } from './Header'
import { Sidebar } from './Sidebar'

interface LayoutProps {
  children: React.ReactNode
}

export function Layout({ children }: LayoutProps) {
  const location = useLocation()
  const isCoursePage = location.pathname.startsWith('/course/')

  return (
    <div className="app-shell">
      <Header />
      <Sidebar />
      <main className="pt-16 pb-20 sm:pb-0 sm:pl-16">
        <div className={`page-frame ${isCoursePage ? 'px-4 py-4 sm:px-5 lg:px-6 max-w-none' : 'px-4 py-6 sm:px-6 lg:px-8 max-w-5xl'}`}>
          {children}
        </div>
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

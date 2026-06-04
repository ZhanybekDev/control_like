import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { SiteHeader } from '@/widgets/site-header'
import { HomePage } from '@/pages/home'
import { AccountsPage } from '@/pages/accounts'
import { CheckPage } from '@/pages/check'
import { AboutPage } from '@/pages/about'

export function RouterProvider() {
  return (
    <BrowserRouter>
      <div className="min-h-screen bg-background text-foreground">
        <SiteHeader />
        <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/accounts" element={<AccountsPage />} />
            <Route path="/check" element={<CheckPage />} />
            <Route path="/about" element={<AboutPage />} />
          </Routes>
        </main>
      </div>
    </BrowserRouter>
  )
}

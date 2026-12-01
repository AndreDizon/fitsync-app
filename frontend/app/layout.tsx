import { Analytics } from '@vercel/analytics/next'
import type { Metadata, Viewport } from 'next'
import { ModalScrollManager } from '@/components/modal-scroll-manager'
import { AppOpening } from '@/components/app-opening'
import { ConfirmationProvider } from '@/components/confirm-dialog'
import './globals.css'
import './theme.css'
import './opening.css'
import './home.css'
import './home-responsive.css'
import './responsive.css'
import './hero-responsive.css'
import './day-selector.css'
import './schedule.css'
import './footer.css'
import './auth.css'
import './auth-mobile.css'

export const metadata: Metadata = {
  title: 'FitSync · Move with intention',
  description: 'A personalized fitness and nutrition companion for building healthier habits.',
  generator: 'v0.app',
  applicationName: 'FitSync',
  icons: {
    icon: [
      {
        url: '/icons/fitsync-32.png',
        sizes: '32x32',
        type: 'image/png',
      },
      {
        url: '/icons/fitsync-192.png',
        sizes: '192x192',
        type: 'image/png',
      },
    ],
    apple: { url: '/icons/fitsync-180.png', sizes: '180x180', type: 'image/png' },
  },
}

export const viewport: Viewport = {
  colorScheme: 'light',
  themeColor: '#ffd522',
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="en">
      <head><link rel="preload" href="/mascot/fox-opening.jpg" as="image" /></head>
      <body className="antialiased">
        <ModalScrollManager />
        <ConfirmationProvider><AppOpening>{children}</AppOpening></ConfirmationProvider>
        {process.env.NODE_ENV === 'production' && <Analytics />}
      </body>
    </html>
  )
}

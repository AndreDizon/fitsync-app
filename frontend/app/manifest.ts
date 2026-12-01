import type { MetadataRoute } from 'next'

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'FitSync',
    short_name: 'FitSync',
    description: 'Your workout and nutrition companion.',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#fffdf5',
    theme_color: '#ffd522',
    icons: [
      { src: '/icons/fitsync-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icons/fitsync-512.png', sizes: '512x512', type: 'image/png' },
    ],
  }
}

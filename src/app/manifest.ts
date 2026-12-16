import { MetadataRoute } from 'next'

export default function manifest(): MetadataRoute.Manifest {
    return {
        name: 'MyBookshelf - Personal Library & Reading Companion',
        short_name: 'MyBookshelf',
        description: 'Track your reading journeys, organize your bookshelf, discover books with AI, and connect with fellow readers.',
        start_url: '/dashboard',
        display: 'standalone',
        background_color: '#fdfbf7',
        theme_color: '#8b4513',
        orientation: 'portrait-primary',
        icons: [
            {
                src: '/icon.png',
                sizes: '192x192',
                type: 'image/png',
            },
            {
                src: '/icon-512.png',
                sizes: '512x512',
                type: 'image/png',
            },
        ],
    }
}

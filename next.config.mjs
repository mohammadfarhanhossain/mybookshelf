/** @type {import('next').NextConfig} */
const nextConfig = {
    images: {
        remotePatterns: [
            {
                protocol: 'https',
                hostname: '**.supabase.co',
                pathname: '/storage/v1/object/public/**',
            },
            {
                protocol: 'https',
                hostname: 'covers.openlibrary.org',
            },
            {
                protocol: 'https',
                hostname: 'images.unsplash.com',
            },
            {
                protocol: 'https',
                hostname: '**.wafilife.com',
            },
            {
                protocol: 'https',
                hostname: '**.rokomari.com',
            },
            {
                protocol: 'https',
                hostname: 'rokbucket.rokomari.io',
            },
            {
                // Bookstore CDN images resolved on demand (catalogue covers)
                protocol: 'https',
                hostname: '**',
            },
        ],
    },
};

export default nextConfig;

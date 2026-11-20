/** @type {import('next').NextConfig} */
const nextConfig = {
images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '**.ngrok-free.app',
        pathname: '/uploads/**',
      },
    ],
  },
  reactStrictMode: true,
  serverExternalPackages: ['mongoose', 'sharp'], // native/Node-only packages stay out of the bundle
};
export default nextConfig;

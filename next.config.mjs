/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  serverExternalPackages: ['mongoose', 'sharp'], // native/Node-only packages stay out of the bundle
  images: {
    // Photos are served by our own route (with an optional ?size=thumb), so allow next/image to use it.
    localPatterns: [{ pathname: '/api/images/**' }],
  },
};
export default nextConfig;

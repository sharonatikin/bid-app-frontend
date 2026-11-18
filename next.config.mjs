/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  serverExternalPackages: ['mongoose', 'sharp'], // native/Node-only packages stay out of the bundle
};
export default nextConfig;

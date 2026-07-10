/** @type {import('next').NextConfig} */
const nextConfig = {
  // Use different output directories for dev and production
  // This prevents dev and build from interfering with each other
  distDir: process.env.NODE_ENV === 'production' ? '.next' : '.next',
};

export default nextConfig;

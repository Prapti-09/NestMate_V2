/** @type {import('next').NextConfig} */
const nextConfig = {
  transpilePackages: ['@nestmate/shared'],
  images: {
    unoptimized: true,
  },
};

export default nextConfig;

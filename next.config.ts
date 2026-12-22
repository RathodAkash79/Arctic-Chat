import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  sassOptions: {
    prependData: `@use './styles/_variables.scss' as *;`,
  },
  images: {
    unoptimized: true,
  },
};

export default nextConfig;

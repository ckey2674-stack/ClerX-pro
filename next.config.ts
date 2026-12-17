import fs from "fs";
import path from "path";
import type { NextConfig } from "next";

let isSymlinkedNodeModules = false;
try {
  isSymlinkedNodeModules = fs.lstatSync(path.join(process.cwd(), "node_modules")).isSymbolicLink();
} catch {
  isSymlinkedNodeModules = false;
}

const nextConfig: NextConfig = {
  serverExternalPackages: ["mongoose", "bcryptjs", "jsonwebtoken"],
  images: {
    unoptimized: true,
  },
  ...(isSymlinkedNodeModules ? { turbopack: { root: "/" } } : {}),
};

export default nextConfig;

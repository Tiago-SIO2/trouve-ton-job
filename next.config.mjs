if (process.env.VERCEL === "1" && process.env.VERCEL_PROJECT_ID !== "prj_HWzrOXThT1bnb2xbqY0xF0YbzHks") {
  throw new Error("Cette branche V3 doit être déployée sur trouve-ton-job-v3.");
}

/** @type {import('next').NextConfig} */
const nextConfig = {experimental:{serverComponentsExternalPackages:["unpdf"]}};

export default nextConfig;

import type { NextConfig } from "next";
import { withEve } from "eve/next";

const nextConfig: NextConfig = {
  // unzipper (pulled in by exceljs) has an optional require of
  // @aws-sdk/client-s3 that the bundler cannot resolve; load exceljs
  // from node_modules at runtime instead of bundling it.
  serverExternalPackages: ["exceljs"],
};

export default withEve(nextConfig);

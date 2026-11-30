import { ogImage } from "@/app/_site/og";

export const alt = "manybots privacy policy";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function Image() {
  return ogImage("Privacy policy", "What we collect, why, and how to take it back.");
}

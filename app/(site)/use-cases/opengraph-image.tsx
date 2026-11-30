import { ogImage } from "@/app/_site/og";

export const alt = "manybots use cases";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function Image() {
  return ogImage("Use cases", "Teaching, pair programming and incident response.");
}

import { ogImage } from "@/app/_site/og";

export const alt = "manybots security and privacy";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function Image() {
  return ogImage("What leaves your computer", "Security and privacy, listed item by item.");
}

import { ogImage } from "@/app/_site/og";

export const alt = "manybots terms of service";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function Image() {
  return ogImage("Terms of service", "The rules for using manybots, in plain language.");
}

import { ogImage } from "@/app/_site/og";

export const alt = "manybots status";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function Image() {
  return ogImage("Is manybots working?", "Live checks of the services a session needs.");
}

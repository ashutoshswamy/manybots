import { ogImage } from "@/app/_site/og";

export const alt = "manybots compared with screen share and pair tools";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function Image() {
  return ogImage("Screen share, pair tools, or the session itself", "An honest comparison.");
}

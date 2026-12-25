import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "The Makeup Store Operations",
    short_name: "TMS Ops",
    description:
      "Inventory, POS and online order operations for THE MAKEUP STORE.",
    start_url: "/",
    display: "standalone",
    background_color: "#f8f7f5",
    theme_color: "#111111",
    icons: [
      {
        src: "/icon-192.png",
        sizes: "192x192",
        type: "image/png",
      },
      {
        src: "/icon-512.png",
        sizes: "512x512",
        type: "image/png",
      },
    ],
  };
}

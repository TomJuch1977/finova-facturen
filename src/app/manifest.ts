import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Finova Facturen",
    short_name: "Facturen",
    description: "Facturen en bonnetjes aanleveren bij je administratiekantoor",
    start_url: "/",
    display: "standalone",
    background_color: "#f8fafc",
    theme_color: "#0f172a",
    lang: "nl",
  };
}

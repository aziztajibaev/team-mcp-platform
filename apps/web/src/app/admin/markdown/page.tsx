import { redirect } from "next/navigation";

/** Eski havola: endi /admin va /admin/servers/... */
export default function LegacyMarkdownPage() {
  redirect("/admin");
}

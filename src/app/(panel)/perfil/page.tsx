import { redirect } from "next/navigation";
import { requireSession } from "@/lib/auth-guard";
import { getLocale } from "@/lib/locale-server";
import { translate } from "@/lib/i18n";
import ProfileForm from "@/components/perfil/ProfileForm";
import BackupSection from "@/components/perfil/BackupSection";
import MusicGenresSection from "@/components/perfil/MusicGenresSection";

export const dynamic = "force-dynamic";

export default async function PerfilPage() {
  const auth = await requireSession();
  if (auth.error) redirect("/login");

  const locale = await getLocale();
  const t = (key: string) => translate(locale, key);

  // Same responsive shell as every other panel page (photos, tasks, …):
  // the panel layout only adds vertical padding, so the page itself must
  // carry the horizontal gutters — px-4 on phones, sm:px-6 from tablets up.
  return (
    <main className="mx-auto max-w-6xl p-4 sm:p-6">
      <div className="mb-6">
        <h1 className="text-2xl font-semibold text-slate-900">{t("p.perfil.title")}</h1>
        <p className="mt-1 text-sm text-slate-500">{t("p.perfil.subtitle")}</p>
      </div>
      <ProfileForm locale={locale} />
      {/* The genre list guests pick from on their invitation. */}
      <div className="mx-auto mt-6 max-w-lg">
        <MusicGenresSection locale={locale} />
      </div>
      {/* Export / restore of the wedding's own data. Always visible: its point
          is the day the server-side backup pipeline is what failed. */}
      <div className="mx-auto max-w-lg">
        <BackupSection locale={locale} />
      </div>
    </main>
  );
}
import { getDictionary } from "@/i18n/get-dictionary";
import { getLocale } from "@/i18n/get-locale";
import { getHostContext } from "@/lib/get-host-context";

export default async function NotFound() {
  const host = await getHostContext();
  const dictionary = getDictionary(await getLocale());
  const parishMiss =
    host.area === "parish" || host.area === "reserved";

  return (
    <div className="flex max-w-2xl flex-col gap-2">
      <h1 className="text-2xl font-semibold tracking-tight">
        {dictionary.notFound.title}
      </h1>
      <p className="text-base leading-7">
        {parishMiss ? dictionary.notFound.parish : dictionary.notFound.page}
      </p>
    </div>
  );
}

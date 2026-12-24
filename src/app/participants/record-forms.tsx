import { Field } from "@/components/field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { getDictionary } from "@/i18n/get-dictionary";
import { savePastoral, saveSacraments } from "@/lib/participant-actions";
import type { PastoralRecord, SacramentRecord } from "@/lib/participant-record";

const selectClass =
  "h-11 w-full rounded-lg border border-input bg-card px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring";

type Copy = ReturnType<typeof getDictionary>["people"];

export function RecordForms({
  participantId,
  query,
  language,
  sacraments,
  pastoral,
  copy,
  section,
}: {
  participantId: string;
  query: string;
  language: "" | "en" | "es";
  sacraments: SacramentRecord;
  pastoral: PastoralRecord;
  copy: Copy;
  section: "sacramental" | "pastoral";
}) {
  if (section === "sacramental") {
    return (
      <form action={saveSacraments} className="flex flex-col gap-4">
        <h3 className="text-lg font-semibold tracking-tight">{copy.sacramentsTitle}</h3>
        <input type="hidden" name="participant_id" value={participantId} />
        <input type="hidden" name="tab" value="sacramental" />
        <input type="hidden" name="q" value={query} />
        <input type="hidden" name="lang" value={language} />
        <label className="flex min-h-11 items-center gap-3 text-base">
          <input type="checkbox" name="is_baptized" defaultChecked={sacraments.isBaptized} className="size-5" />
          {copy.isBaptized}
        </label>
        <Field label={copy.baptismType} htmlFor="baptism_type">
          <select name="baptism_type" className={selectClass} defaultValue={sacraments.baptismType}>
            {Object.entries(copy.baptismTypes).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </Field>
        <Field label={copy.baptismDenomination} htmlFor="baptism_denomination">
          <Input name="baptism_denomination" defaultValue={sacraments.baptismDenomination} maxLength={80} />
        </Field>
        <Field label={copy.baptismDate} htmlFor="baptism_date">
          <Input name="baptism_date" type="date" defaultValue={sacraments.baptismDate} />
        </Field>
        <Field label={copy.baptismParish} htmlFor="baptism_parish">
          <Input name="baptism_parish" defaultValue={sacraments.baptismParish} maxLength={120} />
        </Field>
        <Field label={copy.baptismProof} htmlFor="baptism_proof_status">
          <select name="baptism_proof_status" className={selectClass} defaultValue={sacraments.baptismProofStatus}>
            {Object.entries(copy.proofStatuses).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </Field>
        <label className="flex min-h-11 items-center gap-3 text-base">
          <input type="checkbox" name="has_first_communion" defaultChecked={sacraments.hasFirstCommunion} className="size-5" />
          {copy.firstCommunion}
        </label>
        <label className="flex min-h-11 items-center gap-3 text-base">
          <input type="checkbox" name="has_confirmation" defaultChecked={sacraments.hasConfirmation} className="size-5" />
          {copy.confirmation}
        </label>
        <Button type="submit">{copy.saveSacraments}</Button>
      </form>
    );
  }
  return (
      <form action={savePastoral} className="flex flex-col gap-4">
        <h3 className="text-lg font-semibold tracking-tight">{copy.pastoralTitle}</h3>
        <input type="hidden" name="participant_id" value={participantId} />
        <input type="hidden" name="tab" value="pastoral" />
        <input type="hidden" name="q" value={query} />
        <input type="hidden" name="lang" value={language} />
        <Field label={copy.maritalStatus} htmlFor="marital_status">
          <select name="marital_status" className={selectClass} defaultValue={pastoral.maritalStatus}>
            {Object.entries(copy.maritalStatuses).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </Field>
        <Field label={copy.spouseName} htmlFor="spouse_name">
          <Input name="spouse_name" defaultValue={pastoral.spouseName} maxLength={80} />
        </Field>
        <YesNo label={copy.marriedToCatholic} name="married_to_catholic" value={pastoral.marriedToCatholic} copy={copy} />
        <Field label={copy.marriageOfficiant} htmlFor="marriage_officiant">
          <select name="marriage_officiant" className={selectClass} defaultValue={pastoral.marriageOfficiant}>
            {Object.entries(copy.officiants).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </Field>
        <label className="flex min-h-11 items-center gap-3 text-base">
          <input type="checkbox" name="had_prior_marriage" defaultChecked={pastoral.hadPriorMarriage} className="size-5" />
          {copy.priorMarriage}
        </label>
        <label className="flex min-h-11 items-center gap-3 text-base">
          <input type="checkbox" name="spouse_had_prior_marriage" defaultChecked={pastoral.spouseHadPriorMarriage} className="size-5" />
          {copy.spousePriorMarriage}
        </label>
        <Field label={copy.annulment} htmlFor="annulment_status">
          <select name="annulment_status" className={selectClass} defaultValue={pastoral.annulmentStatus}>
            {Object.entries(copy.annulments).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </Field>
        <label className="flex min-h-11 items-center gap-3 text-base">
          <input type="checkbox" name="marriage_cert_received" defaultChecked={pastoral.marriageCertReceived} className="size-5" />
          {copy.marriageCert}
        </label>
        <YesNo label={copy.cohabiting} name="cohabiting" value={pastoral.cohabiting} copy={copy} />
        <Field label={copy.canonicalReview} htmlFor="canonical_review_status">
          <select name="canonical_review_status" className={selectClass} defaultValue={pastoral.canonicalReviewStatus}>
            {Object.entries(copy.reviews).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </Field>
        <YesNo label={copy.hasChildren} name="has_children" value={pastoral.hasChildren} copy={copy} />
        <Field label={copy.childrenNotes} htmlFor="children_notes">
          <textarea name="children_notes" defaultValue={pastoral.childrenNotes} maxLength={2000} className="min-h-24 w-full rounded-lg border border-input bg-card px-3 py-2 text-base" />
        </Field>
        <Field label={copy.pastoralNotes} htmlFor="pastoral_notes">
          <textarea name="pastoral_notes" defaultValue={pastoral.pastoralNotes} maxLength={2000} className="min-h-24 w-full rounded-lg border border-input bg-card px-3 py-2 text-base" />
        </Field>
        <Button type="submit">{copy.savePastoral}</Button>
      </form>
  );
}

function YesNo({
  label,
  name,
  value,
  copy,
}: {
  label: string;
  name: string;
  value: boolean | null;
  copy: Copy;
}) {
  return (
    <Field label={label} htmlFor={name}>
      <select name={name} className={selectClass} defaultValue={value === null ? "" : value ? "yes" : "no"}>
        <option value="">{copy.unknown}</option>
        <option value="yes">{copy.yes}</option>
        <option value="no">{copy.no}</option>
      </select>
    </Field>
  );
}

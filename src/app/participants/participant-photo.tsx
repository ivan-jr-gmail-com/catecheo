import { photoInitials } from "@/lib/participant-photo";

export function ParticipantPhoto({
  participantId,
  firstName,
  lastName,
  photoPath,
  updatedAt,
  size,
}: {
  participantId: string;
  firstName: string;
  lastName: string;
  photoPath: string;
  updatedAt: string;
  size: "sm" | "lg";
}) {
  const box = size === "lg" ? "size-20 text-xl" : "size-10 text-sm";
  if (!photoPath) {
    return (
      <span
        aria-hidden="true"
        className={`inline-flex shrink-0 items-center justify-center rounded-full bg-navy font-semibold text-ivory ${box}`}
      >
        {photoInitials(firstName, lastName)}
      </span>
    );
  }
  return (
    // Session cookies authorize this route. The image optimizer would drop them.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={`/participants/${participantId}/photo?v=${encodeURIComponent(updatedAt)}`}
      alt=""
      className={`shrink-0 rounded-full object-cover ${box}`}
    />
  );
}

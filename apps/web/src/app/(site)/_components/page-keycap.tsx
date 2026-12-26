import { Keycap } from "@/components/ui/keycap";
import { pageKeycapLabel } from "@/utils/locations";

export function PageKeycap({ page }: { page: number }) {
  return <Keycap>{pageKeycapLabel({ kind: "pdf", page })}</Keycap>;
}

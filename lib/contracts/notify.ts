import "server-only";

import { bookingOrigin } from "@/lib/booking/notify";
import { contractEmail, type ContractLetter } from "@/lib/clients/letters";
import { mailClient } from "@/lib/clients/mail";
import { pushNews } from "@/lib/notifications/push";
import { adminRpc } from "@/lib/supabase/admin";

export async function tellContractSent(revision: string) {
  const pushing = pushNews();
  const [origin, found] = await Promise.all([
    bookingOrigin(),
    adminRpc("app_contract_mail", { revision }),
  ]);
  if (!found.ok) console.error("[contracts] mail", found.message);
  const letter = found.ok ? (found.data as ContractLetter | null) : null;
  await Promise.all(
    (letter?.clients ?? []).map((client) =>
      mailClient(client.email, contractEmail(letter!, client.name, origin)),
    ),
  );
  await pushing;
}

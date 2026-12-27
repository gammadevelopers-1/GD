const COMMON = new Set(
  "the and for with ltd llc inc plc pvt com net org www gmail outlook hotmail yahoo icloud meeting meet call intro introduction discussion chat sync demo group company limited client team gamma developers gammadevelopers dev gdx".split(
    " ",
  ),
);

const spell = (text: string) =>
  text.toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "");

const own = (text: string) =>
  spell(text)
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word && !COMMON.has(word));

const words = (text: string) => own(text).filter((word) => word.length > 2);

const joined = (text: string) => spell(text).replace(/[^\p{L}\p{N}]+/gu, "");

// 0 means nothing about the lead is in the event.
export function eventScore(
  lead: { fullName: string; company: string; email: string | null },
  event: { title: string; guests?: string[] },
) {
  const guests = (event.guests ?? []).map((guest) => guest.toLowerCase());
  const title = joined(event.title);
  let score = 0;
  if (lead.email && guests.includes(lead.email.toLowerCase())) score += 100;
  for (const name of [lead.company, lead.fullName]) {
    if (!words(name).length) continue;
    const short = own(name).join("");
    const whole = short.length > 5 ? short : joined(name);
    if (whole.length > 3 && title.includes(whole)) score += 50;
    if (
      whole.length > 4 &&
      guests.some((guest) => joined(guest).includes(whole))
    )
      score += 40;
  }
  const said = new Set(words(`${event.title} ${guests.join(" ")}`));
  const hints = new Set(words(`${lead.fullName} ${lead.company}`));
  for (const hint of hints) if (said.has(hint)) score += 10;
  return score;
}

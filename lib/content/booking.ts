export const booking = {
  photo: "/team/ghulam.jpeg",
  steps: ["About you", "Pick a time", "All set"],
  facts: { video: "Video call, link by email" },
  form: {
    title: "First, a few quick questions",
    lead: (host: string) =>
      `So ${host} can come prepared and not waste your time.`,
    next: "Pick a time",
    privacy: "We only use this for the meeting.",
    fix: "Please check the answers marked in red.",
  },
  time: {
    title: "Pick a day and time",
    back: "Edit answers",
    empty: "Choose a time to continue",
    confirm: "Confirm meeting",
    confirming: "Booking",
  },
  done: {
    title: (name: string) => `You are booked, ${name}`,
    mail: (email: string) =>
      `The confirmation and invite are going to ${email}.`,
    noMail:
      "We could not send the confirmation email, so please save your link below.",
    google: "Google Calendar",
    other: "Apple or Outlook",
    manage: "Reschedule or cancel",
  },
  closed: {
    title: (host: string) => `${host} is not taking meetings right now`,
    body: "Please check again soon, or write to us and we will find a time.",
  },
  broken: {
    title: "The calendar did not load",
    body: "This is on our side. Please try again in a moment.",
    retry: "Try again",
  },
  manage: {
    eyebrow: "Your meeting",
    heading: { one: "Plans changed?", two: "Pick a new time." },
    title: (name: string) => `Hi ${name}, here is your meeting`,
    move: "Pick a new time",
    cancel: "Cancel meeting",
    join: "Join the meeting",
    keep: "Keep this time",
    moveTitle: "Choose your new time",
    moveConfirm: "Move my meeting",
    moving: "Moving",
    moved: "Your meeting is moved",
    movedBody: "The new invite is on its way to your inbox.",
    cancelledTitle: "This meeting is cancelled",
    cancelledBody:
      "The time is free again. You can book a new one whenever it suits you.",
    pastTitle: "This meeting has already happened",
    pastBody: "Need to talk again? Book another one.",
    bookAgain: "Book a new meeting",
    dialogTitle: "Cancel this meeting?",
    dialogReason: "Anything we should know? (optional)",
    dialogConfirm: "Yes, cancel it",
    dialogKeep: "Keep it",
  },
} as const;

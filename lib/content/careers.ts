export const careers = {
  hero: {
    eyebrow: "Careers",
    heading: { one: "Small team.", two: "Real work." },
    lead: "We build AI-first software for businesses that already run. These are the people we are looking for right now.",
  },
  roles: {
    heading: "Open roles",
    none: {
      title: "No open roles right now",
      body: "New roles show up here first, so check back soon.",
    },
  },
  role: {
    back: "All open roles",
    about: "About the role",
    applyHeading: "Apply",
    applyLead: "Your CV goes straight to the people hiring.",
    closed: {
      title: "This role is closed",
      body: "It is not taking applications any more. Have a look at what else is open.",
      cta: "See open roles",
    },
  },
  form: {
    labels: {
      fullName: "Full name",
      email: "Email",
      phone: "Phone",
      city: "City",
      link: "LinkedIn or portfolio",
      cv: "CV",
    },
    placeholders: {
      fullName: "Your full name",
      email: "you@mail.com",
      phone: "+92 300 1234567",
      city: "Select city",
      link: "linkedin.com/in/you",
    },
    optional: "Optional",
    drop: "Drop your CV, or choose a file",
    dropNote: "PDF or Word, up to 30 MB",
    change: "Change",
    remove: "Remove",
    submit: "Send application",
    sending: "Sending...",
    privacyNote: "Only the people hiring see your CV.",
    error: "Your application did not go through. Try again in a minute.",
    success: {
      title: "Application sent",
      body: "Thank you. We have your CV, and we will get in touch if it is a fit.",
      back: "See other open roles",
    },
  },
} as const;

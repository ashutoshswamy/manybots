// Use-case pages. Each claim maps to something the product does today; limits are stated, not hidden.
export type UseCase = {
  slug: string;
  name: string;
  title: string;
  description: string;
  lead: string;
  setup: string[];
  why: string[];
  limits: string[];
  next: string[]; // slugs of the other use cases to link to
};

export const useCases: UseCase[] = [
  {
    slug: "teaching",
    name: "Teaching",
    title: "Teach with a live coding agent",
    description: "Run a class or workshop where everyone follows one agent session, proposes prompts and rereads the chat afterwards. No installs or subscriptions for students.",
    lead: "Show students how you work with an agent while they follow along, ask the next question and keep the whole conversation afterwards.",
    setup: [
      "Start a session in host mode on your computer, in a folder for the class. The agent and subscription are yours; students need nothing installed beyond the app.",
      "Invite students as editors so they can propose prompts, or as viewers so they can only watch and chat. Links expire, so a link from one class is dead by the next.",
      "Approve the prompts worth running. Everyone sees the answer, the tool use and the diff at the same time.",
      "Afterwards, share a read-only transcript link. You choose how long it lasts, from 5 minutes to no expiry, and it holds the chat, without the file diffs.",
    ],
    why: [
      "Students ask questions as prompts instead of interrupting, and you choose which ones to run.",
      "Everyone watches the same session, so nobody needs to squint at a shared screen or ask you to scroll back.",
      "Tag a student in chat to hand them a question. Hand the run to an editor to let them drive for a while.",
    ],
    limits: [
      "One session holds you and five guests. For a bigger class, run several sessions or have students form groups of five.",
      "In host mode every approved prompt uses your agent subscription, so keep an eye on your usage page.",
      "There is no voice or video. Teach on a call and use manybots next to it.",
    ],
    next: ["pair-programming", "incident-response"],
  },
  {
    slug: "pair-programming",
    name: "Pair programming",
    title: "Pair program with an agent, together",
    description: "Two or three people steer one coding agent from their own machines. Decide the next prompt together, approve it once, and keep the full conversation.",
    lead: "Pairing with an agent works best when everyone sees the same conversation and one person is clearly in charge of what runs.",
    setup: [
      "The person with the project starts the session. In host mode the agent runs on their computer; in the other mode each person runs prompts on their own machine and their own subscription.",
      "Invite your pair as an editor. They propose prompts from their app and you approve or reject them.",
      "Hand the run to your pair when they should drive. Hand it back when you want it back.",
      "Use chat for the talk that is not a prompt: tag each other, flag a diff, say why you rejected something.",
    ],
    why: [
      "One agent, one folder, one running prompt at a time. No two people overwriting each other's edits.",
      "Every change comes with a diff in the chat, so you review what the agent did instead of what it said.",
      "Plan mode lets you ask the agent to think without letting it touch files.",
    ],
    limits: [
      "It is not a shared editor. If you both need to type into the same file at once, use an editor pair tool.",
      "The agent runs one prompt at a time. A second prompt waits for the first to finish.",
    ],
    next: ["teaching", "incident-response"],
  },
  {
    slug: "incident-response",
    name: "Incident response",
    title: "Use a shared agent during an incident",
    description: "Bring responders into one agent session while you investigate. One person drives, others read along and suggest, and the chat is kept for the review.",
    lead: "In an incident the cost is confusion. One shared session gives responders the same facts at the same moment and a record of what was tried.",
    setup: [
      "The on-call engineer starts a session on the machine that can reach what you are investigating, with the access level kept at Files unless the work needs more.",
      "Invite responders with a short-lived link. Give stakeholders the viewer role so they can follow without being able to propose anything.",
      "Responders propose prompts; the owner approves what runs. Tag people in chat to ask for context.",
      "After the incident, read the chat from History, and share a read-only transcript link with the review group.",
    ],
    why: [
      "Everyone sees the same output, so there is one version of what the agent found.",
      "Approval keeps one person accountable for what runs on the machine, which matters when pressure is high.",
      "The saved chat shows which prompts were asked and what came back, in order.",
    ],
    limits: [
      "It is not an incident-management tool. It does not page anyone, track severity or write a timeline for you.",
      "Do not put secrets in prompts. They go to the agent's provider and show up in the chat, which is saved.",
      "Tool activity and diffs are visible to the session while it runs, but they are not saved to the history. Record what you need to keep.",
      "Keep the access level at Files on machines that can reach production. Everything switches off the agent's own safety checks.",
    ],
    next: ["pair-programming", "teaching"],
  },
];

export const bySlug = (slug: string) => useCases.find((u) => u.slug === slug);

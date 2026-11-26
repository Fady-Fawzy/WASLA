// This file seeds both client profiles and their linked demo records.
import { day, projects as sharedProjects } from "../admin/demoData.js";

export const requestTypes = ["Construction", "Renovation", "Site inspection"];

export const accounts = [
  {
    id: "CL-01", type: "Individual", name: "Rana Adel", email: "rana@example.com",
    phone: "+20 100 000 0101", address: "Sheikh Zayed, Giza", initials: "RA",
    site: "Palm Court Villa", finishedSite: "Garden Studio", newSite: "West Court Annex",
    location: "Sheikh Zayed, Giza", engineer: "Omar Sami",
  },
  {
    id: "CL-02", type: "Corporate", name: "Mariam Nabil", email: "mariam@northline.example",
    phone: "+20 100 000 0102", address: "New Cairo, Cairo", initials: "MN",
    site: "East Cairo Residences", finishedSite: "Northline Site Office", newSite: "East Cairo Annex",
    location: "New Cairo, Cairo", engineer: "Omar Sami",
    company: "Northline Developments", contact: "Mariam Nabil", companyEmail: "projects@northline.example",
    companyPhone: "+20 100 000 0103", companyAddress: "New Cairo, Cairo",
  },
];

function seedAccount(account, offset) {
  const ref = (prefix, n) => prefix + "-" + (100 + offset + n);
  const owned = (row) => ({ ...row, clientId: account.id });
  const { site, finishedSite, newSite, location, engineer } = account;
  const requests = [
    { id: ref("CR", 1), title: site, type: "Construction", description: "Build and finish the main property.", status: "Approved", date: day(-52), location },
    { id: ref("CR", 2), title: newSite, type: "Construction", description: "Add an annex with a separate entrance and service access.", status: "Approved", date: day(-12), location },
    { id: ref("CR", 3), title: "Interior renovation", type: "Renovation", description: "Renovate the entrance and improve the lighting.", status: "Pending", date: day(-2), location, area: "95 m²", editable: true },
    { id: ref("CR", 4), title: finishedSite, type: "Renovation", description: "Restore and finish the existing workspace.", status: "Approved", date: day(-150), location },
    { id: ref("CR", 5), title: "Site condition survey", type: "Site inspection", description: "Assess the existing slab before renovation.", status: "Pending", date: day(-1), location },
  ].map(owned);
  const scope = ["Site preparation", "Structural work", "Finishes and handover"];
  const quotes = [
    [1, 1, site, "Accepted", 2400000, -40, -23],
    [2, 2, newSite + " · standard finish", "Pending", 560000, -3, 14],
    [3, 2, newSite + " · upgraded finish", "Pending", 618000, -2, 14],
    [4, 2, newSite + " · previous estimate", "Expired", 520000, -16, -3],
    [5, 4, finishedSite, "Accepted", 350000, -140, -120],
  ].map(([n, request, title, status, amount, date, valid]) => owned({
    id: ref("CQ", n), requestId: ref("CR", request), title, status, amount, date: day(date),
    validUntil: day(valid), canRespond: status === "Pending", scope: n === 3 ? [...scope, "Upgraded finish materials"] : scope,
    summary: "Includes preparation, labor, materials and handover for the agreed scope.",
    attachment: n === 2 ? "annex-standard-quotation.pdf" : undefined,
    breakdown: [["Preparation", amount * 0.15], ["Structure", amount * 0.6], ["Finishes", amount * 0.25]],
  }));
  const projects = [
    owned({
      id: ref("CP", 1), quoteId: quotes[0].id, title: site, status: "In progress",
      completion: 64, start: day(-35), target: day(47), engineer, location,
      summary: "The major structural work is complete. The team is preparing the site for finishes.",
      updates: [{ date: day(-2), text: "Main slab inspection passed." }, { date: day(-9), text: "Internal walls marked for layout review." }],
      tasks: [{ title: "Inspect slab", engineer, status: "Completed", due: day(-2) }, { title: "Approve finish samples", engineer, status: "In progress", due: day(9) }],
      team: [engineer, "Tarek Zaki · Worker"], milestones: ["Structure complete", "Finishes and handover planned"],
      materials: ["Structural steel installed", "Finish samples ready for review"],
    }),
    owned({
      id: ref("CP", 2), quoteId: quotes[4].id, title: finishedSite, status: "Completed",
      completion: 100, start: day(-120), target: day(-21), completed: day(-23), engineer, location,
      summary: "Final inspection and handover are complete.", updates: [{ date: day(-23), text: "Site handed over." }],
      tasks: [{ title: "Final site walk-through", engineer, status: "Completed", due: day(-23) }],
      team: [engineer], milestones: ["Handover complete"], materials: ["Finish installation complete"],
    }),
  ];
  // Keep named project snapshots consistent across the two demo workspaces.
  for (const project of projects) {
    const shared = sharedProjects.find(row => row.name === project.title);
    if (!shared) continue;
    Object.assign(project, { status: shared.status, completion: shared.completion, start: shared.start,
      target: shared.end, engineer: shared.engineer, location: shared.location });
    const quote = quotes.find(row => row.id === project.quoteId);
    quote.amount = shared.budget;
    quote.breakdown = [["Preparation", shared.budget * .15], ["Structure", shared.budget * .6], ["Finishes", shared.budget * .25]];
    quote.date = day(-160);
    quote.validUntil = shared.start;
    const request = requests.find(row => row.id === quote.requestId);
    request.date = day(-170);
    const wasEngineer = project.team[0];
    project.team = project.team.map(name => name === wasEngineer ? shared.engineer : name);
    project.tasks = project.tasks.map(task => ({ ...task, engineer: shared.engineer }));
    if (shared.status === "Completed") project.completed = shared.end;
  }
  const inspections = [
    owned({ id: ref("CI", 1), title: "Annex site walk-through", requestId: requests[1].id, status: "Scheduled", date: day(4), location, engineer, canReschedule: true, needsConfirmation: true }),
    owned({ id: ref("CI", 2), title: "Structural condition review", requestId: requests[0].id, status: "Completed", date: day(-33), location, engineer, result: "Suitable for the planned work.", summary: "Maintain access to the east elevation during preparation." }),
    owned({ id: ref("CI", 3), title: "Site condition survey", requestId: requests[4].id, status: "Pending", date: day(-1), location }),
  ];
  const payments = [
    owned({ id: ref("PAY", 1), projectId: projects[0].id, amount: 185000, date: day(-2), reference: ref("DEMO-BNK", 1), status: "Pending", attachment: "sample-payment.pdf" }),
    owned({ id: ref("PAY", 2), projectId: projects[1].id, amount: 92000, date: day(-24), reference: ref("DEMO-BNK", 2), status: "Verified", attachment: "sample-receipt.pdf" }),
  ];
  const conversations = [
    owned({ id: ref("CM", 1), title: site, contact: engineer, role: "Main engineer", projectId: projects[0].id,
      messages: [{ id: ref("MSG", 1), author: engineer, receive: true, date: day(-1) + "T10:15:00", text: "The site is ready for your review of the finish samples." }] }),
    owned({ id: ref("CM", 2), title: account.company ? "Corporate account support" : "WASLA client support", contact: "WASLA support", role: account.company ? "Corporate account desk" : "Client service",
      messages: [{ id: ref("MSG", 2), author: "WASLA support", receive: true, date: day(-3) + "T14:30:00", text: "Your project records and updates are available in your workspace." }] }),
  ];
  const complaints = [
    owned({ id: ref("CC", 1), title: "Site access hours", status: "Resolved", date: day(-18), description: "Please clarify when the east entrance will be open.", resolution: "Site access hours were posted and shared with the client." }),
  ];
  const notifications = [
    ["quotes", quotes[1].id, "New quotation for " + newSite, day(-2), true],
    ["inspections", inspections[0].id, "Site walk-through scheduled", day(-3), true],
    ["projects", projects[0].id, "Project progress updated to " + projects[0].completion + "%", day(-2), false],
    ["messages", conversations[0].id, "New message from " + engineer, day(-1), true],
    ["requests", requests[4].id, "Site survey request received", day(-1), false],
    ["payments", payments[1].id, "Payment verified", day(-21), false],
  ].map(([kind, recordId, title, date, unread], index) => owned({ id: ref("CN", index + 1), kind, recordId, title, date, unread }));
  return { requests, inspections, quotes, projects, payments, conversations, complaints, notifications };
}

export function createClientDemo() {
  const first = seedAccount(accounts[0], 0);
  const second = seedAccount(accounts[1], 20);
  return { ...Object.fromEntries(Object.keys(first).map((key) => [key, [...first[key], ...second[key]]])), preferences: {} };
}

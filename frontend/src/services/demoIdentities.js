// Explicit demo identifiers: source ordering must never change ownership references.
const staffIds = {
  "Omar Sami": "ENG-01",
  "Lina Ali": "ENG-02",
  "Tarek Zaki": "WRK-01",
  "Mona Galal": "WRK-02",
};
const taskIds = {
  "PR-101|Inspect slab reinforcement": "TSK-101",
  "PR-101|Pour podium slab": "TSK-102",
  "PR-102|Check loading bay finishes": "TSK-103",
  "PR-103|Finish stair landing": "TSK-104",
  "PR-104|Hand over site office": "TSK-105",
};
export function demoStaffId(member) {
  const id = staffIds[member.name];
  if (!id || !id.startsWith(member.role === "Engineer" ? "ENG-" : "WRK-")) {
    throw Error("A stable demo staff identifier is required.");
  }
  return id;
}
export function demoTaskId(task) {
  const id = taskIds[task.project + "|" + task.name];
  if (!id) throw Error("A stable demo task identifier is required.");
  return id;
}

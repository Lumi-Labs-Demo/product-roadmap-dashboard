import { Worker } from "@notionhq/workers"
const worker = new Worker()
export default worker
worker.customBlock("roadmap", {
  name: "Lumi roadmap", description: "Live project roadmap with connected teams and tasks", icon: { type: "emoji", emoji: "🧭" }, slashCommand: "lumi-roadmap", version: 1,
  path: "./blocks/hello-world", command: "npx vite build", output: "dist",
  grants: [{ action: "user.read", resource: "workspace" }, { action: "page.read", resource: ["data_source:projects", "data_source:teams", "data_source:tasks"] }, { action: "page.update", resource: "data_source:projects" }],
  dataSources: {
    projects: { name: "Projects", description: "Roadmap projects", properties: {
      title: { name: "Project", type: "title" }, status: { name: "Status", type: "status" }, priority: { name: "Priority", type: "select" }, dates: { name: "Dates", type: "date" }, teams: { name: "Teams", type: "relation" }, tasks: { name: "Tasks", type: "relation" }, owner: { name: "Project Owner", type: "people" }, blockedReason: { name: "Blocked Reason", type: "rich_text" },
    } },
    teams: { name: "Teams", description: "Teams linked to projects", properties: { title: { name: "Name", type: "title" } } },
    tasks: { name: "Tasks", description: "Tasks linked to projects", properties: { title: { name: "Task name", type: "title" }, status: { name: "Status", type: "status" }, due: { name: "Due", type: "date" } } },
  },
})

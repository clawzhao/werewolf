import { onRequestPost as __api_a2a_task_js_onRequestPost } from "C:\\projects\\ai\\aiwerewolf\\functions\\api\\a2a\\task.js"

export const routes = [
    {
      routePath: "/api/a2a/task",
      mountPath: "/api/a2a",
      method: "POST",
      middlewares: [],
      modules: [__api_a2a_task_js_onRequestPost],
    },
  ]
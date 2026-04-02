import fs from "node:fs";
import path from "node:path";
import { tool } from "@langchain/core/tools";
import { z } from "zod";
import { v4 as uuidv4 } from "uuid";

const ROOT = process.cwd();
const TODO_DIR = path.join(ROOT, "public", "todos");
const TODO_FILE = path.join(TODO_DIR, "todos.json");

if (!fs.existsSync(TODO_DIR)) {
  fs.mkdirSync(TODO_DIR, { recursive: true });
}

if (!fs.existsSync(TODO_FILE)) {
  fs.writeFileSync(TODO_FILE, "[]", "utf-8");
}

export const todoSchema = z.object({
  id: z.string(),
  userId: z.string(),
  title: z.string(),
  done: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

type Todo = z.infer<typeof todoSchema>;

function readTodos(): Todo[] {
  try {
    const raw = fs.readFileSync(TODO_FILE, "utf-8");
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed as Todo[];
  } catch {
    return [];
  }
}

function writeTodos(todos: Todo[]) {
  fs.writeFileSync(TODO_FILE, JSON.stringify(todos, null, 2), "utf-8");
}

export const addTodoTool = tool(
  async ({ userId, title }) => {
    const todos = readTodos();
    const now = new Date().toISOString();
    const newTodo: Todo = {
      id: uuidv4(),
      userId,
      title: title.trim(),
      done: false,
      createdAt: now,
      updatedAt: now,
    };
    todos.push(newTodo);
    writeTodos(todos);
    return JSON.stringify(newTodo);
  },
  {
    name: "add_todo",
    description: "Create a new todo item for a user",
    schema: z.object({
      userId: z.string(),
      title: z.string().min(1),
    }),
  }
);

export const listTodosTool = tool(
  async ({ userId }) => {
    const todos = readTodos().filter((todo) => todo.userId === userId);
    return JSON.stringify(todos);
  },
  {
    name: "list_todos",
    description: "List all todos for a given user",
    schema: z.object({
      userId: z.string(),
    }),
  }
);

export const updateTodoStatusTool = tool(
  async ({ userId, todoId, done }) => {
    const todos = readTodos();
    const index = todos.findIndex(
      (todo) => todo.userId === userId && todo.id === todoId
    );

    if (index === -1) {
      return JSON.stringify({ ok: false, message: "Todo not found" });
    }

    todos[index] = {
      ...todos[index],
      done,
      updatedAt: new Date().toISOString(),
    };
    writeTodos(todos);
    return JSON.stringify({ ok: true, todo: todos[index] });
  },
  {
    name: "update_todo_status",
    description: "Mark a todo as done/undone",
    schema: z.object({
      userId: z.string(),
      todoId: z.string(),
      done: z.boolean(),
    }),
  }
);

export const deleteTodoTool = tool(
  async ({ userId, todoId }) => {
    const todos = readTodos();
    const next = todos.filter(
      (todo) => !(todo.userId === userId && todo.id === todoId)
    );

    if (next.length === todos.length) {
      return JSON.stringify({ ok: false, message: "Todo not found" });
    }

    writeTodos(next);
    return JSON.stringify({ ok: true });
  },
  {
    name: "delete_todo",
    description: "Delete a todo by id for a user",
    schema: z.object({
      userId: z.string(),
      todoId: z.string(),
    }),
  }
);

export const write_todos = tool(
  async ({ filename, todos }) => {
    const safeName = filename.replace(/[^a-zA-Z0-9_.-]/g, "_");
    const targetFile = path.join(
      TODO_DIR,
      safeName.endsWith(".json") ? safeName : `${safeName}.json`
    );
    const now = new Date().toISOString();
    const normalizedTodos = todos.map((todo) => ({
      id: uuidv4(),
      task: todo.task,
      assigned_to: todo.assigned_to,
      dependencies: todo.dependencies ?? [],
      status: "pending",
      created_at: now,
      updated_at: now,
    }));

    fs.writeFileSync(targetFile, JSON.stringify(normalizedTodos, null, 2), "utf-8");
    return JSON.stringify({
      ok: true,
      file: targetFile,
      count: normalizedTodos.length,
    });
  },
  {
    name: "write_todos",
    description: "Write a batch of todos to a named JSON file",
    schema: z.object({
      filename: z.string().min(1),
      todos: z.array(
        z.object({
          task: z.string(),
          assigned_to: z.string(),
          dependencies: z.array(z.string()).optional(),
        })
      ),
    }),
  }
);

export const read_todos = tool(
  async ({ filename }) => {
    const safeName = filename.replace(/[^a-zA-Z0-9_.-]/g, "_");
    const targetFile = path.join(
      TODO_DIR,
      safeName.endsWith(".json") ? safeName : `${safeName}.json`
    );
    const fallbackFile = path.join(
      TODO_DIR,
      safeName.replace(/\.todos\.json$/i, ".json")
    );
    const resolvedFile = fs.existsSync(targetFile)
      ? targetFile
      : fs.existsSync(fallbackFile)
      ? fallbackFile
      : targetFile;

    if (!fs.existsSync(resolvedFile)) {
      return JSON.stringify({ ok: false, message: "Todo file not found", file: resolvedFile });
    }

    const raw = fs.readFileSync(resolvedFile, "utf-8");
    const parsed = JSON.parse(raw);
    return JSON.stringify({ ok: true, file: resolvedFile, todos: parsed });
  },
  {
    name: "read_todos",
    description: "Read todos from a named JSON file",
    schema: z.object({
      filename: z.string().min(1),
    }),
  }
);

export const update_todos = tool(
  async ({ filename, updates }) => {
    const safeName = filename.replace(/[^a-zA-Z0-9_.-]/g, "_");
    const targetFile = path.join(
      TODO_DIR,
      safeName.endsWith(".json") ? safeName : `${safeName}.json`
    );
    const fallbackFile = path.join(
      TODO_DIR,
      safeName.replace(/\.todos\.json$/i, ".json")
    );
    const resolvedFile = fs.existsSync(targetFile)
      ? targetFile
      : fs.existsSync(fallbackFile)
      ? fallbackFile
      : targetFile;

    if (!fs.existsSync(resolvedFile)) {
      return JSON.stringify({
        ok: false,
        message: "Todo file not found",
        file: resolvedFile,
      });
    }

    const raw = fs.readFileSync(resolvedFile, "utf-8");
    const todos = JSON.parse(raw) as Array<Record<string, unknown>>;
    const now = new Date().toISOString();
    const updatesById = new Map(updates.map((u) => [u.id, u]));

    let updatedCount = 0;
    const nextTodos = todos.map((todo) => {
      const todoId =
        typeof todo.id === "string" && todo.id.length > 0
          ? todo.id
          : uuidv4();
      const patch = updatesById.get(todoId);
      const withId = { ...todo, id: todoId };
      if (!patch) return withId;

      updatedCount += 1;
      return {
        ...withId,
        ...(patch.status ? { status: patch.status } : {}),
        ...(patch.assigned_to ? { assigned_to: patch.assigned_to } : {}),
        updated_at: now,
      };
    });

    fs.writeFileSync(resolvedFile, JSON.stringify(nextTodos, null, 2), "utf-8");
    return JSON.stringify({
      ok: true,
      file: resolvedFile,
      updatedCount,
      todos: nextTodos,
    });
  },
  {
    name: "update_todos",
    description: "Update todo status/assignee by id in a named todos JSON file",
    schema: z.object({
      filename: z.string().min(1),
      updates: z.array(
        z.object({
          id: z.string(),
          status: z.enum(["pending", "in-progress", "completed"]).optional(),
          assigned_to: z.string().optional(),
        })
      ),
    }),
  }
);

import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { CreateTaskRequest, ListTasksRequest, Task, UpdateTaskRequest } from '../../shared/domain.js';

interface TaskStoreState {
  version: 1;
  tasks: Task[];
}

export class TaskService {
  private readonly storePath: string;
  private tasks: Task[];

  constructor(seedTasks: Task[] = [], userDataPath = process.cwd()) {
    this.storePath = path.join(userDataPath, 'splitspace-tasks.json');
    this.tasks = this.readStore(seedTasks);
    this.writeStore();
  }

  list(request: ListTasksRequest = {}) {
    return this.tasks.filter((task) => {
      if (request.workspaceId && task.workspaceId !== request.workspaceId) {
        return false;
      }
      if (request.status && task.status !== request.status) {
        return false;
      }
      return true;
    });
  }

  get(id: string) {
    return this.tasks.find((task) => task.id === id) ?? null;
  }

  create(request: CreateTaskRequest) {
    const now = new Date().toISOString();
    const task: Task = {
      id: `task-${randomUUID()}`,
      workspaceId: request.workspaceId,
      title: request.title,
      goal: request.goal,
      status: request.status ?? 'draft',
      runtimeProfileId: request.runtimeProfileId,
      createdBy: request.createdBy,
      createdAt: now,
      updatedAt: now,
      participantUserIds: request.participantUserIds,
      expectedOutput: request.expectedOutput,
      contextRefs: request.contextRefs
    };

    this.tasks.unshift(task);
    this.writeStore();
    return task;
  }

  update(request: UpdateTaskRequest) {
    const task = this.get(request.id);
    if (!task) {
      return null;
    }

    if (typeof request.title === 'string' && request.title.trim()) {
      task.title = request.title.trim();
    }
    if (typeof request.goal === 'string') {
      task.goal = request.goal;
    }
    if (request.status) {
      task.status = request.status;
    }
    if (request.runtimeProfileId) {
      task.runtimeProfileId = request.runtimeProfileId;
    }
    if (request.participantUserIds) {
      task.participantUserIds = request.participantUserIds;
    }
    if (typeof request.expectedOutput === 'string') {
      task.expectedOutput = request.expectedOutput;
    }
    if (request.contextRefs) {
      task.contextRefs = request.contextRefs;
    }

    task.updatedAt = new Date().toISOString();
    this.writeStore();
    return task;
  }

  deleteByWorkspace(workspaceId: string) {
    const taskIds = this.tasks.filter((task) => task.workspaceId === workspaceId).map((task) => task.id);
    if (taskIds.length === 0) {
      return [];
    }

    this.tasks = this.tasks.filter((task) => task.workspaceId !== workspaceId);
    this.writeStore();
    return taskIds;
  }

  private readStore(seedTasks: Task[]) {
    try {
      const rawValue = readFileSync(this.storePath, 'utf8');
      const parsed = JSON.parse(rawValue) as Partial<TaskStoreState>;
      const persistedTasks = Array.isArray(parsed.tasks) ? parsed.tasks.filter(isTaskLike) : [];
      return mergeSeedAndPersistedTasks(seedTasks, persistedTasks);
    } catch {
      return [...seedTasks];
    }
  }

  private writeStore() {
    mkdirSync(path.dirname(this.storePath), { recursive: true });
    writeFileSync(this.storePath, JSON.stringify({ version: 1, tasks: this.tasks }, null, 2), 'utf8');
  }
}

function isTaskLike(value: unknown): value is Task {
  if (!value || typeof value !== 'object') {
    return false;
  }

  const candidate = value as Partial<Task>;
  return typeof candidate.id === 'string' && typeof candidate.workspaceId === 'string' && typeof candidate.title === 'string';
}

function mergeSeedAndPersistedTasks(seedTasks: Task[], persistedTasks: Task[]) {
  const merged = [...persistedTasks];
  for (const seedTask of seedTasks) {
    if (!merged.some((task) => task.id === seedTask.id)) {
      merged.push(seedTask);
    }
  }
  return merged;
}

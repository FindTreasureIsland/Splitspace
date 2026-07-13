import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { CreateTaskRunRequest, ListTaskRunsRequest, TaskRun, UpdateTaskRunRequest } from '../../shared/domain.js';

interface TaskRunStoreState {
  version: 1;
  taskRuns: TaskRun[];
}

export class TaskRunService {
  private readonly storePath: string;
  private taskRuns: TaskRun[];

  constructor(seedTaskRuns: TaskRun[] = [], userDataPath = process.cwd()) {
    this.storePath = path.join(userDataPath, 'splitspace-task-runs.json');
    this.taskRuns = this.readStore(seedTaskRuns);
    this.writeStore();
  }

  list(request: ListTaskRunsRequest = {}) {
    return this.taskRuns.filter((taskRun) => {
      if (request.taskId && taskRun.taskId !== request.taskId) {
        return false;
      }
      if (request.status && taskRun.status !== request.status) {
        return false;
      }
      return true;
    });
  }

  get(id: string) {
    return this.taskRuns.find((taskRun) => taskRun.id === id) ?? null;
  }

  create(request: CreateTaskRunRequest) {
    const taskRun: TaskRun = {
      id: `run-${randomUUID()}`,
      taskId: request.taskId,
      runtimeProfileId: request.runtimeProfileId,
      status: 'running',
      startedAt: new Date().toISOString(),
      inputContextItemIds: request.inputContextItemIds,
      output: ''
    };

    this.taskRuns.unshift(taskRun);
    this.writeStore();
    return taskRun;
  }

  update(request: UpdateTaskRunRequest) {
    const taskRun = this.get(request.id);
    if (!taskRun) {
      return null;
    }

    if (request.status) {
      taskRun.status = request.status;
    }
    if (typeof request.endedAt === 'string') {
      taskRun.endedAt = request.endedAt;
    }
    if ('exitCode' in request) {
      taskRun.exitCode = request.exitCode;
    }
    if (request.inputContextItemIds) {
      taskRun.inputContextItemIds = request.inputContextItemIds;
    }
    if (typeof request.outputContextItemId === 'string') {
      taskRun.outputContextItemId = request.outputContextItemId;
    }
    if (typeof request.output === 'string') {
      taskRun.output = request.output;
    }
    if (typeof request.error === 'string') {
      taskRun.error = request.error;
    }

    this.writeStore();
    return taskRun;
  }

  appendOutput(id: string, text: string) {
    const taskRun = this.get(id);
    if (!taskRun || !text) {
      return null;
    }

    taskRun.output = `${taskRun.output ?? ''}${text}`;
    this.writeStore();
    return taskRun;
  }

  deleteByTaskIds(taskIds: string[]) {
    const taskIdSet = new Set(taskIds);
    const before = this.taskRuns.length;
    this.taskRuns = this.taskRuns.filter((taskRun) => !taskIdSet.has(taskRun.taskId));
    if (this.taskRuns.length !== before) {
      this.writeStore();
    }
  }

  private readStore(seedTaskRuns: TaskRun[]) {
    try {
      const rawValue = readFileSync(this.storePath, 'utf8');
      const parsed = JSON.parse(rawValue) as Partial<TaskRunStoreState>;
      const persistedTaskRuns = Array.isArray(parsed.taskRuns) ? parsed.taskRuns.filter(isTaskRunLike) : [];
      return mergeSeedAndPersistedTaskRuns(seedTaskRuns, persistedTaskRuns);
    } catch {
      return [...seedTaskRuns];
    }
  }

  private writeStore() {
    mkdirSync(path.dirname(this.storePath), { recursive: true });
    writeFileSync(this.storePath, JSON.stringify({ version: 1, taskRuns: this.taskRuns }, null, 2), 'utf8');
  }
}

function isTaskRunLike(value: unknown): value is TaskRun {
  if (!value || typeof value !== 'object') {
    return false;
  }

  const candidate = value as Partial<TaskRun>;
  return typeof candidate.id === 'string' && typeof candidate.taskId === 'string' && typeof candidate.runtimeProfileId === 'string';
}

function mergeSeedAndPersistedTaskRuns(seedTaskRuns: TaskRun[], persistedTaskRuns: TaskRun[]) {
  const merged = [...persistedTaskRuns];
  for (const seedTaskRun of seedTaskRuns) {
    if (!merged.some((taskRun) => taskRun.id === seedTaskRun.id)) {
      merged.push(seedTaskRun);
    }
  }
  return merged;
}

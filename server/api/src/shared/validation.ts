import { badRequest } from './errors.js';
import type { ContextItemType, TaskContextRelation, WorkspaceMemberRole, WorkspaceMemberStatus, WorkspaceStatus } from './types.js';

export const contextItemTypes = new Set<ContextItemType>([
  'document',
  'message',
  'task',
  'task_goal',
  'working_note',
  'change_event',
  'decision',
  'agent_output',
  'file_ref',
  'validation',
  'follow_up',
  'summary',
  'notification',
  'workspace_context_pack',
]);

export const contextItemSources = new Set(['user', 'agent', 'system']);
export const contributionStates = new Set(['raw', 'candidate', 'accepted', 'integrated', 'archived']);
export const artifactTypes = new Set(['original_file', 'extracted_text', 'markdown_snapshot', 'json_snapshot', 'thumbnail', 'index_manifest']);

export const taskContextRelations = new Set<TaskContextRelation>(['input', 'output', 'reference']);
export const workspaceStatuses = new Set<WorkspaceStatus>(['active', 'archived', 'deleted']);
export const memberRoles = new Set<WorkspaceMemberRole>(['owner', 'member']);
export const memberStatuses = new Set<WorkspaceMemberStatus>(['active', 'invited', 'removed']);

export const assertObject = (value: unknown, label: string): Record<string, unknown> => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw badRequest(`${label} must be an object`);
  }
  return value as Record<string, unknown>;
};

export function readString(source: Record<string, unknown>, key: string): string;
export function readString(source: Record<string, unknown>, key: string, required: true): string;
export function readString(source: Record<string, unknown>, key: string, required: false): string | undefined;
export function readString(source: Record<string, unknown>, key: string, required = true): string | undefined {
  const value = source[key];
  if (value === undefined || value === null) {
    if (required) throw badRequest(`${key} is required`);
    return undefined;
  }
  if (typeof value !== 'string' || !value.trim()) {
    throw badRequest(`${key} must be a non-empty string`);
  }
  return value.trim();
}

export function readRecord(source: Record<string, unknown>, key: string): Record<string, unknown>;
export function readRecord(source: Record<string, unknown>, key: string, required: true): Record<string, unknown>;
export function readRecord(source: Record<string, unknown>, key: string, required: false): Record<string, unknown>;
export function readRecord(source: Record<string, unknown>, key: string, required = true): Record<string, unknown> {
  const value = source[key];
  if (value === undefined || value === null) {
    if (required) throw badRequest(`${key} is required`);
    return {};
  }
  return assertObject(value, key);
}

export const readLimit = (value: string | null, defaultLimit = 50, maxLimit = 100): number => {
  if (!value) return defaultLimit;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > maxLimit) {
    throw badRequest(`limit must be an integer from 1 to ${maxLimit}`);
  }
  return parsed;
};

export const assertPayloadSize = (payload: Record<string, unknown>, maxBytes = 64 * 1024) => {
  const byteLength = Buffer.byteLength(JSON.stringify(payload), 'utf8');
  if (byteLength > maxBytes) {
    throw badRequest(`payload exceeds ${maxBytes} bytes`, 'payload_too_large');
  }
};

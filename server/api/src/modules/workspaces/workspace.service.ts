import { badRequest, conflict, forbidden, notFound } from '../../shared/errors.js';
import { createId, nowIso } from '../../shared/ids.js';
import { memberRoles, memberStatuses, readString, workspaceStatuses } from '../../shared/validation.js';
import type { ServerState, ServerWorkspace, User, WorkspaceMember, WorkspaceMemberRole, WorkspaceMemberStatus, WorkspaceStatus } from '../../shared/types.js';

export class WorkspaceService {
  listForUser(state: ServerState, userId: string): ServerWorkspace[] {
    if (areTeamWorkspacesVisibleToAll()) {
      void userId;
      return state.workspaces.filter((workspace) => workspace.status !== 'deleted');
    }
    const workspaceIds = new Set(
      state.workspaceMembers
        .filter((member) => member.userId === userId && member.status === 'active')
        .map((member) => member.workspaceId),
    );
    return state.workspaces.filter((workspace) => workspace.status !== 'deleted' && workspaceIds.has(workspace.id));
  }

  create(state: ServerState, user: User, input: Record<string, unknown>): ServerWorkspace {
    const name = readString(input, 'name');
    const timestamp = nowIso();
    const workspace: ServerWorkspace = {
      id: createId('wsp'),
      name,
      ownerUserId: user.id,
      status: 'active',
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    const ownerMember: WorkspaceMember = {
      id: createId('wsm'),
      workspaceId: workspace.id,
      userId: user.id,
      role: 'owner',
      status: 'active',
      joinedAt: timestamp,
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    state.workspaces.push(workspace);
    state.workspaceMembers.push(ownerMember);
    state.workspaceVersionCounters[workspace.id] = 0;
    return workspace;
  }

  getVisible(state: ServerState, workspaceId: string, userId: string): ServerWorkspace {
    if (areTeamWorkspacesVisibleToAll()) {
      void userId;
      return this.getExistingWorkspace(state, workspaceId);
    }
    this.assertActiveMember(state, workspaceId, userId);
    return this.getExistingWorkspace(state, workspaceId);
  }

  update(state: ServerState, workspaceId: string, userId: string, input: Record<string, unknown>): ServerWorkspace {
    this.assertOwner(state, workspaceId, userId);
    const workspace = this.getExistingWorkspace(state, workspaceId);
    if (input.name !== undefined) workspace.name = readString(input, 'name') ?? workspace.name;
    if (input.status !== undefined) {
      if (typeof input.status !== 'string' || !workspaceStatuses.has(input.status as WorkspaceStatus)) {
        throw badRequest('status must be active, archived, or deleted');
      }
      workspace.status = input.status as WorkspaceStatus;
    }
    workspace.updatedAt = nowIso();
    return workspace;
  }

  listMembers(state: ServerState, workspaceId: string, userId: string): WorkspaceMember[] {
    this.assertActiveMember(state, workspaceId, userId);
    return state.workspaceMembers.filter((member) => member.workspaceId === workspaceId && member.status !== 'removed');
  }

  addMember(state: ServerState, workspaceId: string, actorUserId: string, input: Record<string, unknown>): WorkspaceMember {
    this.assertOwner(state, workspaceId, actorUserId);
    const email = readString(input, 'email', false)?.toLowerCase();
    const userId = readString(input, 'userId', false);
    if (!email && !userId) throw badRequest('email or userId is required');

    const user = userId
      ? state.users.find((candidate) => candidate.id === userId)
      : state.users.find((candidate) => candidate.email === email);
    if (!user) throw notFound('User must dev-login before being added as a member');

    const role = this.readRole(input.role, 'member');
    const status = this.readStatus(input.status, 'active');
    const existing = state.workspaceMembers.find((member) => member.workspaceId === workspaceId && member.userId === user.id);
    const timestamp = nowIso();

    if (existing) {
      if (existing.status === 'active') throw conflict('User is already an active member', 'member_exists');
      existing.role = role;
      existing.status = status;
      existing.joinedAt = status === 'active' ? (existing.joinedAt ?? timestamp) : existing.joinedAt;
      existing.updatedAt = timestamp;
      return existing;
    }

    const member: WorkspaceMember = {
      id: createId('wsm'),
      workspaceId,
      userId: user.id,
      role,
      status,
      joinedAt: status === 'active' ? timestamp : undefined,
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    state.workspaceMembers.push(member);
    return member;
  }

  removeMember(state: ServerState, workspaceId: string, actorUserId: string, userId: string): WorkspaceMember {
    this.assertOwner(state, workspaceId, actorUserId);
    const member = state.workspaceMembers.find((candidate) => candidate.workspaceId === workspaceId && candidate.userId === userId);
    if (!member) throw notFound('Workspace member not found');
    if (member.role === 'owner') throw badRequest('Workspace owner cannot be removed');
    member.status = 'removed';
    member.updatedAt = nowIso();
    return member;
  }

  assertActiveMember(state: ServerState, workspaceId: string, userId: string): WorkspaceMember {
    const workspace = this.getExistingWorkspace(state, workspaceId);
    if (workspace.status === 'deleted') throw notFound('Workspace not found');
    const member = state.workspaceMembers.find(
      (candidate) => candidate.workspaceId === workspaceId && candidate.userId === userId && candidate.status === 'active',
    );
    if (!member && areTeamWorkspacesVisibleToAll()) {
      const timestamp = nowIso();
      const teamMember: WorkspaceMember = {
        id: createId('wsm'),
        workspaceId,
        userId,
        role: 'member',
        status: 'active',
        joinedAt: timestamp,
        createdAt: timestamp,
        updatedAt: timestamp,
      };
      state.workspaceMembers.push(teamMember);
      return teamMember;
    }
    if (!member) throw forbidden();
    return member;
  }

  private assertOwner(state: ServerState, workspaceId: string, userId: string): WorkspaceMember {
    const member = this.assertActiveMember(state, workspaceId, userId);
    if (member.role !== 'owner') throw forbidden('Workspace owner role is required');
    return member;
  }

  getExistingWorkspace(state: ServerState, workspaceId: string): ServerWorkspace {
    const workspace = state.workspaces.find((candidate) => candidate.id === workspaceId);
    if (!workspace) throw notFound('Workspace not found');
    return workspace;
  }

  private readRole(value: unknown, fallback: WorkspaceMemberRole): WorkspaceMemberRole {
    if (value === undefined) return fallback;
    if (typeof value !== 'string' || !memberRoles.has(value as WorkspaceMemberRole)) throw badRequest('role must be owner or member');
    return value as WorkspaceMemberRole;
  }

  private readStatus(value: unknown, fallback: WorkspaceMemberStatus): WorkspaceMemberStatus {
    if (value === undefined) return fallback;
    if (typeof value !== 'string' || !memberStatuses.has(value as WorkspaceMemberStatus)) {
      throw badRequest('status must be active, invited, or removed');
    }
    return value as WorkspaceMemberStatus;
  }
}

function areTeamWorkspacesVisibleToAll() {
  return process.env.SPLITSPACE_TEAM_WORKSPACES_VISIBLE_TO_ALL !== 'false';
}

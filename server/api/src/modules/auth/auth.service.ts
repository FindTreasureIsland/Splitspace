import { createId, nowIso } from '../../shared/ids.js';
import { unauthorized } from '../../shared/errors.js';
import type { ServerState, User } from '../../shared/types.js';

const tokenPrefix = 'dev:';

export class AuthService {
  devLogin(state: ServerState, input: { email: string; displayName?: string; avatarUrl?: string }): { user: User; token: string } {
    const email = input.email.toLowerCase();
    const existing = state.users.find((user) => user.email === email);
    const timestamp = nowIso();

    if (existing) {
      existing.displayName = input.displayName?.trim() || existing.displayName;
      existing.avatarUrl = input.avatarUrl ?? existing.avatarUrl;
      existing.updatedAt = timestamp;
      return { user: existing, token: this.createDevToken(existing.id) };
    }

    const user: User = {
      id: createId('usr'),
      email,
      displayName: input.displayName?.trim() || email.split('@')[0] || email,
      avatarUrl: input.avatarUrl,
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    state.users.push(user);
    return { user, token: this.createDevToken(user.id) };
  }

  authenticate(state: ServerState, authorization: string | undefined): User {
    const token = authorization?.startsWith('Bearer ') ? authorization.slice('Bearer '.length).trim() : undefined;
    if (!token?.startsWith(tokenPrefix)) throw unauthorized();

    const userId = token.slice(tokenPrefix.length);
    const user = state.users.find((candidate) => candidate.id === userId);
    if (!user) throw unauthorized('Invalid bearer token');
    return user;
  }

  createDevToken(userId: string): string {
    return `${tokenPrefix}${userId}`;
  }
}

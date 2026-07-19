import { Agent, type AgentMessage } from '@earendil-works/pi-agent-core';
import { getModel } from '@earendil-works/pi-ai';
import { badRequest } from '../../shared/errors.js';
import { createId, nowIso } from '../../shared/ids.js';
import { readString } from '../../shared/validation.js';
import type { ServerEnv } from '../../config/env.js';
import type { InboxService } from '../inbox/inbox.service.js';
import type { ContextService } from '../context/context.service.js';
import type {
  ContextItemId,
  ServerContextItem,
  ServerSharedContextArtifact,
  ServerState,
  ServerSystemAgentRun,
  SystemAgentRunKind,
  UserId,
  WorkspaceContextPackType,
  WorkspaceId,
} from '../../shared/types.js';

interface PiAgentInputPack {
  workspaceId: WorkspaceId;
  kind: SystemAgentRunKind;
  question?: string;
  contextItems: ServerContextItem[];
  artifacts: ServerSharedContextArtifact[];
  packType?: WorkspaceContextPackType;
}

interface PiAgentOutput {
  title: string;
  summary: string;
  details: string[];
  risks: string[];
  pendingDecisions: string[];
  answer?: string;
  confidence: 'low' | 'medium' | 'high';
}

type SystemAgentRuntimeConfig = Pick<ServerEnv, 'systemAgentRuntime' | 'systemAgentProvider' | 'systemAgentModel' | 'systemAgentModelId' | 'systemAgentBaseUrl' | 'systemAgentApiKey' | 'systemAgentApiKeyEnv'>;

interface SystemAgentAdapter {
  run(input: PiAgentInputPack): Promise<PiAgentOutput>;
}

type InboxDispatchInput = Parameters<InboxService['createItem']>[1] extends infer Input
  ? Omit<Input, 'workspaceId' | 'recipientUserId'>
  : never;

class LocalSystemAgentAdapter implements SystemAgentAdapter {
  async run(input: PiAgentInputPack): Promise<PiAgentOutput> {
    const acceptedItems = input.contextItems.filter((item) => item.contributionState !== 'archived');
    const recentItems = [...acceptedItems].sort((left, right) => right.createdAt.localeCompare(left.createdAt)).slice(0, 8);
    const decisions = acceptedItems.filter((item) => item.type === 'decision').slice(0, 5).map((item) => item.summary);
    const agentOutputs = acceptedItems.filter((item) => item.type === 'agent_output').slice(0, 5).map((item) => item.summary);
    const documents = acceptedItems.filter((item) => item.type === 'document' || item.type === 'file_ref').slice(0, 5).map((item) => item.summary);
    const risks = inferRisks(acceptedItems);
    const pendingDecisions = inferPendingDecisions(acceptedItems);
    const details = [
      `ContextItem 总数：${acceptedItems.length}`,
      `Artifact 总数：${input.artifacts.length}`,
      ...recentItems.map((item) => `${item.type}: ${item.summary}`),
    ];

    if (input.kind === 'qa') {
      const question = input.question?.trim() ?? '';
      return {
        title: `Workspace QA：${question.slice(0, 40) || '未命名问题'}`,
        summary: answerQuestion(question, acceptedItems),
        details,
        risks,
        pendingDecisions,
        answer: answerQuestion(question, acceptedItems),
        confidence: acceptedItems.length > 0 ? 'medium' : 'low',
      };
    }

    return {
      title: 'Workspace Context Pack',
      summary: [
        `当前 Workspace 已沉淀 ${acceptedItems.length} 条上下文，包含 ${input.artifacts.length} 个共享材料。`,
        decisions.length ? `关键决策：${decisions.join('；')}` : '',
        agentOutputs.length ? `近期 Agent 输出：${agentOutputs.join('；')}` : '',
        documents.length ? `主要参考材料：${documents.join('；')}` : '',
      ].filter(Boolean).join('\n'),
      details,
      risks,
      pendingDecisions,
      confidence: acceptedItems.length >= 3 ? 'high' : acceptedItems.length > 0 ? 'medium' : 'low',
    };
  }
}

class PiSystemAgentAdapter implements SystemAgentAdapter {
  constructor(private readonly config: SystemAgentRuntimeConfig) {}

  async run(input: PiAgentInputPack): Promise<PiAgentOutput> {
    const model = this.resolveModel();
    const agent = new Agent({
      initialState: {
        systemPrompt: buildSystemPrompt(),
        model,
        thinkingLevel: 'off',
        tools: [],
        messages: [],
      },
      getApiKey: (provider) => this.resolveApiKey(provider),
      toolExecution: 'sequential',
    });

    await agent.prompt(buildUserPrompt(input));
    if (agent.state.errorMessage) {
      throw new Error(agent.state.errorMessage);
    }
    const text = extractLastAssistantText(agent.state.messages);
    if (!text) {
      throw new Error('Pi Agent returned an empty response.');
    }
    return normalizePiAgentOutput(text, input);
  }

  private resolveApiKey(provider: string) {
    if (this.config.systemAgentApiKey) return this.config.systemAgentApiKey;
    const explicitEnv = this.config.systemAgentApiKeyEnv;
    if (explicitEnv && process.env[explicitEnv]) return process.env[explicitEnv];
    if (provider === 'anthropic') return process.env.ANTHROPIC_API_KEY;
    if (provider === 'openai') return process.env.OPENAI_API_KEY;
    if (provider === 'google') return process.env.GEMINI_API_KEY ?? process.env.GOOGLE_API_KEY;
    return undefined;
  }

  private resolveModel() {
    const model = getModel(this.config.systemAgentProvider as never, this.config.systemAgentModel as never);
    return {
      ...model,
      id: this.config.systemAgentModelId ?? model.id,
      name: this.config.systemAgentModelId ?? model.name,
      baseUrl: this.config.systemAgentBaseUrl ?? model.baseUrl,
    };
  }
}

export class PiAgentService {
  private readonly adapter: SystemAgentAdapter;

  constructor(
    private readonly contextService: ContextService,
    private readonly inboxService: InboxService,
    config: SystemAgentRuntimeConfig,
  ) {
    this.adapter = config.systemAgentRuntime === 'pi' ? new PiSystemAgentAdapter(config) : new LocalSystemAgentAdapter();
  }

  listRuns(state: ServerState, workspaceId: WorkspaceId): ServerSystemAgentRun[] {
    return state.systemAgentRuns.filter((run) => run.workspaceId === workspaceId).sort((left, right) => right.createdAt.localeCompare(left.createdAt));
  }

  async createContextPack(state: ServerState, workspaceId: WorkspaceId, userId: UserId, input: Record<string, unknown>) {
    const packType = readPackType(input.packType ?? 'summary');
    const contextItems = listAgentContextItems(state, workspaceId);
    const artifacts = listAgentArtifacts(state, workspaceId);
    const run = this.startRun(state, workspaceId, userId, 'workspace_context_pack', contextItems, artifacts, { packType });

    try {
      const output = await this.adapter.run({ workspaceId, kind: 'workspace_context_pack', contextItems, artifacts, packType });
      const contextItem = this.contextService.createContextItem(state, workspaceId, userId, {
        type: 'workspace_context_pack',
        source: 'system',
        contributionState: 'integrated',
        sourceAgentRunId: run.id,
        sourceContextItemIds: contextItems.map((item) => item.id),
        summary: output.summary.slice(0, 500) || 'Workspace Context Pack',
        payload: {
          packType,
          title: output.title,
          summary: output.summary,
          details: output.details,
          risks: output.risks,
          pendingDecisions: output.pendingDecisions,
          evidenceContextItemIds: contextItems.map((item) => item.id),
          evidenceArtifactIds: artifacts.map((artifact) => artifact.id),
          confidence: output.confidence,
          agent: 'pi-compatible-system-agent',
        },
      });
      run.outputContextItemId = contextItem.id;
      run.status = 'success';
      run.result = contextItem.payload;
      run.completedAt = nowIso();
      const inboxItems = this.dispatchPackInbox(state, workspaceId, run.id, contextItem.id, output);
      return { run, contextItem, inboxItems };
    } catch (error) {
      run.status = 'failed';
      run.error = error instanceof Error ? error.message : 'Unknown Pi Agent error';
      run.completedAt = nowIso();
      return { run };
    }
  }

  async answerQuestion(state: ServerState, workspaceId: WorkspaceId, userId: UserId, input: Record<string, unknown>) {
    const question = readString(input, 'question');
    const contextItems = listAgentContextItems(state, workspaceId);
    const artifacts = listAgentArtifacts(state, workspaceId);
    const run = this.startRun(state, workspaceId, userId, 'qa', contextItems, artifacts, { prompt: question });
    try {
      const output = await this.adapter.run({ workspaceId, kind: 'qa', question, contextItems, artifacts });
      const contextItem = this.contextService.createContextItem(state, workspaceId, userId, {
        type: 'summary',
        source: 'system',
        contributionState: 'accepted',
        sourceAgentRunId: run.id,
        sourceContextItemIds: contextItems.map((item) => item.id),
        summary: output.answer ?? output.summary,
        payload: {
          question,
          answer: output.answer ?? output.summary,
          evidenceContextItemIds: contextItems.map((item) => item.id),
          evidenceArtifactIds: artifacts.map((artifact) => artifact.id),
          confidence: output.confidence,
          agent: 'pi-compatible-system-agent',
        },
      });
      run.outputContextItemId = contextItem.id;
      run.status = 'success';
      run.result = contextItem.payload;
      run.completedAt = nowIso();
      const answer = output.answer ?? output.summary;
      const inboxItems = this.dispatchToWorkspaceMembers(state, workspaceId, {
        type: 'qa',
        title: `Workspace QA：${question.slice(0, 40) || '未命名问题'}`,
        body: answer,
        priority: 'normal',
        sourceContextItemId: contextItem.id,
        sourceSystemAgentRunId: run.id,
      });
      return { run, answer, contextItem, inboxItems };
    } catch (error) {
      run.status = 'failed';
      run.error = error instanceof Error ? error.message : 'Unknown Pi Agent error';
      run.completedAt = nowIso();
      return { run };
    }
  }

  generateRisks(state: ServerState, workspaceId: WorkspaceId, userId: UserId) {
    const contextItems = listAgentContextItems(state, workspaceId);
    const artifacts = listAgentArtifacts(state, workspaceId);
    const run = this.startRun(state, workspaceId, userId, 'risk', contextItems, artifacts);
    const risks = inferRisks(contextItems);
    const pendingDecisions = inferPendingDecisions(contextItems);
    const createdItems: ServerContextItem[] = [];
    const inboxItems = [];

    for (const risk of risks) {
      const contextItem = this.contextService.createContextItem(state, workspaceId, userId, {
        type: 'notification',
        source: 'system',
        contributionState: 'accepted',
        sourceAgentRunId: run.id,
        sourceContextItemIds: contextItems.map((item) => item.id),
        summary: `风险：${risk}`,
        payload: { kind: 'risk', risk, agent: 'pi-compatible-system-agent' },
      });
      createdItems.push(contextItem);
      inboxItems.push(...this.dispatchToWorkspaceMembers(state, workspaceId, {
        type: 'risk',
        title: 'Workspace 风险提醒',
        body: risk,
        priority: 'high',
        sourceContextItemId: contextItem.id,
        sourceSystemAgentRunId: run.id,
      }));
    }

    for (const decision of pendingDecisions) {
      const contextItem = this.contextService.createContextItem(state, workspaceId, userId, {
        type: 'decision',
        source: 'system',
        contributionState: 'candidate',
        sourceAgentRunId: run.id,
        sourceContextItemIds: contextItems.map((item) => item.id),
        summary: `待决事项：${decision}`,
        payload: { kind: 'pending_decision', pendingDecision: decision, agent: 'pi-compatible-system-agent' },
      });
      createdItems.push(contextItem);
      inboxItems.push(...this.dispatchToWorkspaceMembers(state, workspaceId, {
        type: 'pending_decision',
        title: 'Workspace 待决事项',
        body: decision,
        priority: 'normal',
        sourceContextItemId: contextItem.id,
        sourceSystemAgentRunId: run.id,
      }));
    }

    run.status = 'success';
    run.result = { risks, pendingDecisions };
    run.completedAt = nowIso();
    return { run, contextItems: createdItems, inboxItems };
  }

  private startRun(
    state: ServerState,
    workspaceId: WorkspaceId,
    userId: UserId,
    kind: SystemAgentRunKind,
    contextItems: ServerContextItem[],
    artifacts: ServerSharedContextArtifact[],
    extra: { packType?: WorkspaceContextPackType; prompt?: string } = {},
  ): ServerSystemAgentRun {
    const run: ServerSystemAgentRun = {
      id: createId('sysrun'),
      workspaceId,
      kind,
      packType: extra.packType,
      inputContextItemIds: contextItems.map((item) => item.id),
      inputArtifactIds: artifacts.map((artifact) => artifact.id),
      status: 'running',
      prompt: extra.prompt,
      createdBy: userId,
      createdAt: nowIso(),
    };
    state.systemAgentRuns.unshift(run);
    return run;
  }

  private dispatchPackInbox(state: ServerState, workspaceId: WorkspaceId, runId: string, contextItemId: string, output: PiAgentOutput) {
    const inboxItems = this.dispatchToWorkspaceMembers(state, workspaceId, {
      type: 'summary',
      title: 'Workspace Context Pack 已更新',
      body: output.summary,
      priority: output.risks.length > 0 ? 'high' : 'normal',
      sourceContextItemId: contextItemId,
      sourceSystemAgentRunId: runId,
    });

    for (const risk of output.risks) {
      inboxItems.push(...this.dispatchToWorkspaceMembers(state, workspaceId, {
        type: 'risk',
        title: 'Workspace 风险提醒',
        body: risk,
        priority: 'high',
        sourceContextItemId: contextItemId,
        sourceSystemAgentRunId: runId,
      }));
    }

    for (const decision of output.pendingDecisions) {
      inboxItems.push(...this.dispatchToWorkspaceMembers(state, workspaceId, {
        type: 'pending_decision',
        title: 'Workspace 待决事项',
        body: decision,
        priority: 'normal',
        sourceContextItemId: contextItemId,
        sourceSystemAgentRunId: runId,
      }));
    }

    return inboxItems;
  }

  private dispatchToWorkspaceMembers(state: ServerState, workspaceId: WorkspaceId, input: InboxDispatchInput) {
    return state.workspaceMembers
      .filter((member) => member.workspaceId === workspaceId && member.status === 'active')
      .map((member) => this.inboxService.createItem(state, { ...input, workspaceId, recipientUserId: member.userId }));
  }
}

function listAgentContextItems(state: ServerState, workspaceId: WorkspaceId) {
  return state.contextItems
    .filter((item) => item.workspaceId === workspaceId && !item.deletedAt && item.type !== 'workspace_context_pack')
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt));
}

function listAgentArtifacts(state: ServerState, workspaceId: WorkspaceId) {
  return state.sharedContextArtifacts.filter((artifact) => artifact.workspaceId === workspaceId && (artifact.status === 'uploaded' || artifact.status === 'stale'));
}

function buildSystemPrompt() {
  return [
    'You are the Splitspace Server System Agent.',
    'You organize shared Workspace Context into reliable summaries, risks, pending decisions, and QA answers.',
    'Use only the JSON input provided by the server. Do not request filesystem, process, network, or credential access.',
    'Return only valid JSON with this shape: {"title": string, "summary": string, "details": string[], "risks": string[], "pendingDecisions": string[], "answer"?: string, "confidence": "low" | "medium" | "high"}.',
    'Write concise Chinese by default unless the input clearly requires another language.',
  ].join('\n');
}

function buildUserPrompt(input: PiAgentInputPack) {
  return JSON.stringify({
    task: input.kind,
    question: input.question,
    packType: input.packType,
    workspaceId: input.workspaceId,
    contextItems: input.contextItems.slice(0, 80).map((item) => ({
      id: item.id,
      type: item.type,
      source: item.source,
      contributionState: item.contributionState,
      sourceTaskId: item.sourceTaskId,
      summary: item.summary,
      payload: item.payload,
      createdAt: item.createdAt,
    })),
    artifacts: input.artifacts.slice(0, 80).map((artifact) => ({
      id: artifact.id,
      contextItemId: artifact.contextItemId,
      artifactType: artifact.artifactType,
      contentHash: artifact.contentHash,
      byteSize: artifact.byteSize,
      mimeType: artifact.mimeType,
      status: artifact.status,
    })),
  });
}

function extractLastAssistantText(messages: AgentMessage[]) {
  const assistant = [...messages].reverse().find((message) => message.role === 'assistant');
  if (!assistant || !Array.isArray(assistant.content)) return '';
  return assistant.content
    .filter((part): part is Extract<(typeof assistant.content)[number], { type: 'text' }> => part.type === 'text')
    .map((part) => part.text)
    .join('\n')
    .trim();
}

async function normalizePiAgentOutput(text: string, input: PiAgentInputPack): Promise<PiAgentOutput> {
  const parsed = parseJsonObject(text);
  const local = new LocalSystemAgentAdapter();
  if (!parsed) return local.run(input);
  return {
    title: readOutputString(parsed.title, input.kind === 'qa' ? 'Workspace QA' : 'Workspace Context Pack'),
    summary: readOutputString(parsed.summary, text.slice(0, 1000) || 'Pi Agent 未返回摘要。'),
    details: readOutputStringArray(parsed.details),
    risks: readOutputStringArray(parsed.risks),
    pendingDecisions: readOutputStringArray(parsed.pendingDecisions),
    answer: typeof parsed.answer === 'string' ? parsed.answer : undefined,
    confidence: parsed.confidence === 'high' || parsed.confidence === 'medium' || parsed.confidence === 'low' ? parsed.confidence : 'medium',
  };
}

function parseJsonObject(text: string): Record<string, unknown> | null {
  const trimmed = text.trim();
  const candidates = [
    trimmed,
    trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i)?.[1]?.trim(),
    trimmed.match(/\{[\s\S]*\}/)?.[0],
  ].filter((candidate): candidate is string => Boolean(candidate));

  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed as Record<string, unknown>;
    } catch {
      // Try the next candidate.
    }
  }
  return null;
}

function readOutputString(value: unknown, fallback: string) {
  return typeof value === 'string' && value.trim() ? value.trim() : fallback;
}

function readOutputStringArray(value: unknown) {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0).map((item) => item.trim()) : [];
}

function readPackType(value: unknown): WorkspaceContextPackType {
  if (value === 'summary' || value === 'detail' || value === 'evidence') return value;
  throw badRequest('packType must be summary, detail, or evidence');
}

function inferRisks(items: ServerContextItem[]) {
  const riskKeywords = ['risk', '风险', '失败', 'blocked', '阻塞', 'error', '错误'];
  const risks = items
    .filter((item) => riskKeywords.some((keyword) => `${item.summary} ${JSON.stringify(item.payload)}`.toLowerCase().includes(keyword.toLowerCase())))
    .slice(0, 5)
    .map((item) => item.summary);
  return risks.length ? risks : [];
}

function inferPendingDecisions(items: ServerContextItem[]) {
  const decisionKeywords = ['todo', '待决', 'pending', '需要确认', '决策'];
  return items
    .filter((item) => item.type === 'decision' || decisionKeywords.some((keyword) => `${item.summary} ${JSON.stringify(item.payload)}`.toLowerCase().includes(keyword.toLowerCase())))
    .slice(0, 5)
    .map((item) => item.summary);
}

function answerQuestion(question: string, items: ServerContextItem[]) {
  if (!items.length) return '当前 Workspace 还没有可用于回答问题的共享 Context。';
  const tokens = question.toLowerCase().split(/\s+/).filter(Boolean);
  const ranked = items
    .map((item) => ({
      item,
      score: tokens.reduce((score, token) => score + (`${item.summary} ${JSON.stringify(item.payload)}`.toLowerCase().includes(token) ? 1 : 0), 0),
    }))
    .sort((left, right) => right.score - left.score || right.item.createdAt.localeCompare(left.item.createdAt))
    .slice(0, 5)
    .map(({ item }) => `- ${item.type}: ${item.summary}`)
    .join('\n');
  return `基于当前 Workspace Context，相关信息如下：\n${ranked}`;
}

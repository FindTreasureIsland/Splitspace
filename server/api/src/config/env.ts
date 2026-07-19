import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export interface ServerEnv {
  port: number;
  dataFilePath: string;
  artifactRootPath: string;
  systemAgentRuntime: 'local' | 'pi';
  systemAgentProvider: string;
  systemAgentModel: string;
  systemAgentModelId?: string;
  systemAgentBaseUrl?: string;
  systemAgentApiKey?: string;
  systemAgentApiKeyEnv?: string;
}

let envFileLoaded = false;

export const readEnv = (): ServerEnv => {
  loadDotEnv();
  return {
    port: Number(process.env.SPLITSPACE_SERVER_PORT ?? process.env.PORT ?? 8787),
    dataFilePath: process.env.SPLITSPACE_SERVER_DATA ?? join(process.cwd(), 'server/.data/splitspace-server.json'),
    artifactRootPath: process.env.SPLITSPACE_ARTIFACT_ROOT ?? join(process.cwd(), 'server/.data/artifacts'),
    systemAgentRuntime: process.env.SPLITSPACE_SYSTEM_AGENT_RUNTIME === 'pi' ? 'pi' : 'local',
    systemAgentProvider: process.env.SPLITSPACE_SYSTEM_AGENT_PROVIDER ?? 'anthropic',
    systemAgentModel: process.env.SPLITSPACE_SYSTEM_AGENT_MODEL ?? 'claude-3-7-sonnet-20250219',
    systemAgentModelId: process.env.SPLITSPACE_SYSTEM_AGENT_MODEL_ID,
    systemAgentBaseUrl: process.env.SPLITSPACE_SYSTEM_AGENT_BASE_URL,
    systemAgentApiKey: process.env.SPLITSPACE_SYSTEM_AGENT_API_KEY,
    systemAgentApiKeyEnv: process.env.SPLITSPACE_SYSTEM_AGENT_API_KEY_ENV,
  };
};

function loadDotEnv() {
  if (envFileLoaded) return;
  envFileLoaded = true;

  const envPath = join(process.cwd(), '.env');
  if (!existsSync(envPath)) return;

  const content = readFileSync(envPath, 'utf8');
  for (const line of content.split(/\r?\n/)) {
    const parsed = parseEnvLine(line);
    if (!parsed) continue;
    const { key, value } = parsed;
    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

function parseEnvLine(line: string) {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith('#')) return null;

  const separatorIndex = trimmed.indexOf('=');
  if (separatorIndex <= 0) return null;

  const key = trimmed.slice(0, separatorIndex).trim().replace(/^export\s+/, '');
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) return null;

  const rawValue = trimmed.slice(separatorIndex + 1).trim();
  return { key, value: parseEnvValue(rawValue) };
}

function parseEnvValue(rawValue: string) {
  if (rawValue.startsWith('"') && rawValue.endsWith('"')) {
    return rawValue.slice(1, -1).replace(/\\n/g, '\n').replace(/\\r/g, '\r').replace(/\\t/g, '\t').replace(/\\"/g, '"');
  }
  if (rawValue.startsWith("'") && rawValue.endsWith("'")) {
    return rawValue.slice(1, -1);
  }
  const commentIndex = rawValue.search(/\s#/);
  return (commentIndex >= 0 ? rawValue.slice(0, commentIndex) : rawValue).trim();
}

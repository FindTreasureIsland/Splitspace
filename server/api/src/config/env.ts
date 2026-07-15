import { join } from 'node:path';

export interface ServerEnv {
  port: number;
  dataFilePath: string;
}

export const readEnv = (): ServerEnv => ({
  port: Number(process.env.SPLITSPACE_SERVER_PORT ?? process.env.PORT ?? 8787),
  dataFilePath: process.env.SPLITSPACE_SERVER_DATA ?? join(process.cwd(), 'server/.data/splitspace-server.json'),
});

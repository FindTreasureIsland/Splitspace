import { JsonDataStore } from './db/store.js';
import { readEnv } from './config/env.js';
import { SplitspaceServerApp } from './app.js';

const env = readEnv();
const store = new JsonDataStore(env.dataFilePath);
const app = new SplitspaceServerApp(store, env);
const server = app.createHttpServer();

server.listen(env.port, () => {
  console.log(`Splitspace Server API listening on http://127.0.0.1:${env.port}`);
  console.log(`Data file: ${env.dataFilePath}`);
});

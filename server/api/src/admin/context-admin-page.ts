export const renderContextAdminPage = () => String.raw`<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Splitspace Server Context Admin</title>
    <style>
      :root {
        color-scheme: dark;
        --bg: #0f1117;
        --panel: #171b24;
        --panel-2: #202634;
        --text: #eef2ff;
        --muted: #98a2b3;
        --line: #30384a;
        --accent: #7cdbff;
        --good: #79e2a7;
        --warn: #ffd166;
        --bad: #ff7a90;
      }
      * { box-sizing: border-box; }
      body {
        margin: 0;
        background: radial-gradient(circle at top left, rgba(124, 219, 255, 0.12), transparent 28rem), var(--bg);
        color: var(--text);
        font: 14px/1.5 Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      }
      header {
        padding: 28px 32px 20px;
        border-bottom: 1px solid var(--line);
        background: rgba(15, 17, 23, 0.86);
        position: sticky;
        top: 0;
        backdrop-filter: blur(16px);
        z-index: 5;
      }
      h1 { margin: 0; font-size: 26px; letter-spacing: -0.02em; }
      h2 { margin: 0 0 12px; font-size: 16px; }
      .sub { color: var(--muted); margin-top: 6px; }
      main { padding: 24px 32px 40px; display: grid; gap: 18px; }
      .grid { display: grid; grid-template-columns: 360px 1fr; gap: 18px; align-items: start; }
      .panel { background: rgba(23, 27, 36, 0.92); border: 1px solid var(--line); border-radius: 18px; padding: 18px; box-shadow: 0 18px 42px rgba(0,0,0,0.22); }
      .row { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; }
      .stack { display: grid; gap: 12px; }
      label { display: grid; gap: 6px; color: var(--muted); font-size: 12px; }
      input, select, button, textarea {
        border: 1px solid var(--line);
        border-radius: 12px;
        background: var(--panel-2);
        color: var(--text);
        padding: 10px 12px;
        font: inherit;
      }
      input, select, textarea { width: 100%; }
      textarea { min-height: 72px; resize: vertical; }
      button { cursor: pointer; font-weight: 650; }
      button.primary { background: linear-gradient(135deg, #248cff, #69d2ff); border: 0; color: #06111f; }
      button.ghost { background: transparent; }
      button:disabled { opacity: 0.5; cursor: not-allowed; }
      .metric-grid { display: grid; grid-template-columns: repeat(5, minmax(120px, 1fr)); gap: 12px; }
      .metric { background: var(--panel-2); border: 1px solid var(--line); border-radius: 14px; padding: 14px; }
      .metric b { display: block; font-size: 24px; line-height: 1.1; }
      .metric span { color: var(--muted); font-size: 12px; }
      .workspace-list { display: grid; gap: 8px; }
      .workspace-card { padding: 12px; border: 1px solid var(--line); border-radius: 14px; background: var(--panel-2); cursor: pointer; }
      .workspace-card.active { border-color: var(--accent); box-shadow: 0 0 0 1px rgba(124,219,255,0.35) inset; }
      .workspace-card strong { display: block; }
      .workspace-card small, .meta { color: var(--muted); }
      .toolbar { display: grid; grid-template-columns: 1fr 160px 120px; gap: 10px; margin-bottom: 12px; }
      .agent-panel { border: 1px solid rgba(124,219,255,0.28); background: rgba(124,219,255,0.07); border-radius: 16px; padding: 14px; margin-bottom: 14px; display: grid; gap: 12px; }
      .agent-actions { display: grid; grid-template-columns: 160px repeat(3, minmax(120px, auto)); gap: 10px; align-items: end; }
      .agent-qa { display: grid; grid-template-columns: 1fr auto; gap: 10px; align-items: end; }
      .cards { display: grid; gap: 10px; }
      .item { border: 1px solid var(--line); border-radius: 16px; background: var(--panel-2); padding: 14px; }
      .item-head { display: flex; justify-content: space-between; gap: 12px; align-items: start; }
      .item-title { font-size: 15px; font-weight: 700; }
      .badges { display: flex; gap: 6px; flex-wrap: wrap; justify-content: flex-end; }
      .badge { border: 1px solid var(--line); border-radius: 999px; padding: 3px 8px; color: var(--muted); font-size: 12px; }
      .badge.type { color: var(--accent); border-color: rgba(124,219,255,0.5); }
      .badge.deleted { color: var(--bad); border-color: rgba(255,122,144,0.5); }
      .badge.link { color: var(--good); border-color: rgba(121,226,167,0.45); }
      .badge.artifact { color: var(--warn); border-color: rgba(255,209,102,0.5); }
      .artifact-actions { display: flex; gap: 8px; margin-top: 10px; flex-wrap: wrap; }
      .artifact-actions a, .artifact-actions button { color: var(--accent); text-decoration: none; border: 1px solid rgba(124,219,255,0.45); border-radius: 999px; padding: 4px 9px; font-size: 12px; background: transparent; }
      .task-summary { border-color: rgba(124,219,255,0.35); background: rgba(124,219,255,0.08); }
      .task-table { display: grid; gap: 8px; margin-top: 12px; }
      .task-table div { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 10px; align-items: center; padding: 8px 10px; border: 1px solid var(--line); border-radius: 12px; background: rgba(11,13,18,0.45); }
      .task-table code { overflow: hidden; color: var(--accent); text-overflow: ellipsis; white-space: nowrap; }
      .task-table span { color: var(--muted); font-size: 12px; }
      pre { margin: 12px 0 0; white-space: pre-wrap; word-break: break-word; background: #0b0d12; border: 1px solid var(--line); border-radius: 12px; padding: 12px; color: #c7d2fe; max-height: 280px; overflow: auto; }
      .empty, .error { color: var(--muted); padding: 20px; border: 1px dashed var(--line); border-radius: 14px; text-align: center; }
      .error { color: var(--bad); border-color: rgba(255,122,144,0.5); }
      @media (max-width: 900px) { .grid, .metric-grid, .toolbar { grid-template-columns: 1fr; } header, main { padding-left: 18px; padding-right: 18px; } }
    </style>
  </head>
  <body>
    <header>
      <h1>Splitspace Server Context Admin</h1>
      <div class="sub">查看同步到 Server 的 Workspace Context、TaskContextLink 与 serverVersion 游标。</div>
    </header>
    <main>
      <section class="panel stack">
        <h2>登录</h2>
        <div class="row">
          <label style="min-width:260px; flex:1">Dev email
            <input id="email" value="local-user@splitspace.dev" autocomplete="email" />
          </label>
          <label style="min-width:220px; flex:1">Bearer token
            <input id="token" placeholder="登录后自动保存，也可手动粘贴" />
          </label>
          <button class="primary" id="loginBtn">Dev login</button>
          <button class="ghost" id="refreshBtn">刷新</button>
        </div>
        <div class="meta" id="userInfo">尚未登录。</div>
      </section>

      <section class="metric-grid">
        <div class="metric"><b id="workspaceCount">0</b><span>Workspaces</span></div>
        <div class="metric"><b id="contextCount">0</b><span>Context items</span></div>
        <div class="metric"><b id="linkCount">0</b><span>Task links</span></div>
        <div class="metric"><b id="artifactCount">0</b><span>Artifacts</span></div>
        <div class="metric"><b id="latestVersion">0</b><span>Latest version</span></div>
      </section>

      <section class="grid">
        <aside class="panel stack">
          <h2>Workspaces</h2>
          <div id="workspaceList" class="workspace-list empty">登录后加载 workspace。</div>
        </aside>
        <section class="panel">
          <div class="toolbar">
            <input id="search" placeholder="搜索 summary / payload / taskId / sourceTaskId / sourceId" />
            <select id="typeFilter">
              <option value="">全部类型</option>
              <option value="task_goal">task_goal</option>
              <option value="document">document</option>
              <option value="message">message</option>
              <option value="task">task</option>
              <option value="working_note">working_note</option>
              <option value="change_event">change_event</option>
              <option value="decision">decision</option>
              <option value="agent_output">agent_output</option>
              <option value="file_ref">file_ref</option>
              <option value="validation">validation</option>
              <option value="follow_up">follow_up</option>
              <option value="summary">summary</option>
              <option value="notification">notification</option>
              <option value="workspace_context_pack">workspace_context_pack</option>
            </select>
            <button id="reloadWorkspaceBtn">重新加载</button>
          </div>
          <div class="agent-panel">
            <div class="item-head">
              <div>
                <div class="item-title">Server System Agent</div>
                <div class="meta">触发 Phase 5：WorkspaceContextPack、风险 / 待决事项、Workspace QA。</div>
              </div>
              <div class="badges"><span class="badge type">Pi Agent</span></div>
            </div>
            <div class="agent-actions">
              <label>Pack 类型
                <select id="packType">
                  <option value="summary">summary</option>
                  <option value="detail">detail</option>
                  <option value="evidence">evidence</option>
                </select>
              </label>
              <button class="primary" id="createPackBtn">生成 Context Pack</button>
              <button id="detectRisksBtn">检测风险 / 待决</button>
              <button class="ghost" id="reloadAgentBtn">刷新结果</button>
            </div>
            <div class="agent-qa">
              <label>Workspace QA
                <textarea id="agentQuestion" placeholder="例如：这个 workspace 当前有哪些关键上下文和风险？"></textarea>
              </label>
              <button class="primary" id="askAgentBtn">提问</button>
            </div>
            <div class="meta" id="agentStatus">选择 workspace 后可操作。</div>
          </div>
          <div id="status" class="meta">请选择一个 workspace。</div>
          <div id="contextList" class="cards" style="margin-top:12px"></div>
        </section>
      </section>
    </main>
    <script>
      const state = { token: localStorage.getItem('splitspace.admin.token') || '', user: null, workspaces: [], selectedWorkspaceId: '', contextItems: [], taskLinks: [], artifacts: [], systemRuns: [], inboxItems: [], latestVersion: 0 };
      const $ = (id) => document.getElementById(id);
      $('token').value = state.token;
      $('email').value = localStorage.getItem('splitspace.admin.email') || 'local-user@splitspace.dev';

      const api = async (path, options = {}) => {
        const headers = Object.assign({ 'content-type': 'application/json' }, options.headers || {});
        if (state.token) headers.authorization = 'Bearer ' + state.token;
        const response = await fetch(path, Object.assign({}, options, { headers }));
        const json = await response.json();
        if (!response.ok) throw new Error(json.error ? json.error.message : response.statusText);
        return json;
      };

      const setError = (error) => { $('status').innerHTML = '<div class="error">' + escapeHtml(error.message || String(error)) + '</div>'; };
      const escapeHtml = (value) => String(value ?? '').replace(/[&<>"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[char]));
      const formatJson = (value) => JSON.stringify(value, null, 2);

      async function login() {
        const email = $('email').value.trim();
        const result = await api('/auth/dev-login', { method: 'POST', body: JSON.stringify({ email, displayName: email.split('@')[0] }) });
        state.token = result.token;
        state.user = result.user;
        $('token').value = state.token;
        localStorage.setItem('splitspace.admin.token', state.token);
        localStorage.setItem('splitspace.admin.email', email);
        renderUser();
        await loadWorkspaces();
      }

      async function hydrateFromToken() {
        state.token = $('token').value.trim();
        if (!state.token) return;
        localStorage.setItem('splitspace.admin.token', state.token);
        const result = await api('/auth/me');
        state.user = result.user;
        renderUser();
        await loadWorkspaces();
      }

      function renderUser() {
        $('userInfo').textContent = state.user ? '当前用户：' + state.user.displayName + ' <' + state.user.email + '> · ' + state.user.id : '尚未登录。';
      }

      async function loadWorkspaces() {
        const result = await api('/workspaces');
        state.workspaces = result.workspaces || [];
        const persistedWorkspaceId = localStorage.getItem('splitspace.admin.workspaceId') || '';
        if (persistedWorkspaceId && state.workspaces.some((workspace) => workspace.id === persistedWorkspaceId)) {
          state.selectedWorkspaceId = persistedWorkspaceId;
        }
        if (state.selectedWorkspaceId && !state.workspaces.some((workspace) => workspace.id === state.selectedWorkspaceId)) {
          state.selectedWorkspaceId = '';
        }
        if (!state.selectedWorkspaceId && state.workspaces[0]) state.selectedWorkspaceId = state.workspaces[0].id;
        renderWorkspaces();
        if (state.selectedWorkspaceId) await loadWorkspaceData();
      }

      async function loadWorkspaceData() {
        if (!state.selectedWorkspaceId) return;
        const syncResult = await api('/sync/pull?workspaceId=' + encodeURIComponent(state.selectedWorkspaceId) + '&afterVersion=0&limit=500');
        const artifactResult = await api('/workspaces/' + encodeURIComponent(state.selectedWorkspaceId) + '/artifacts');
        const runsResult = await api('/workspaces/' + encodeURIComponent(state.selectedWorkspaceId) + '/system-agent/runs');
        const inboxResult = await api('/workspaces/' + encodeURIComponent(state.selectedWorkspaceId) + '/inbox?limit=100');
        const changes = syncResult.changes || [];
        state.contextItems = changes.filter((change) => change.entityType === 'context_item').map((change) => change.entity);
        state.taskLinks = changes.filter((change) => change.entityType === 'task_context_link').map((change) => change.entity);
        state.artifacts = artifactResult.artifacts || changes.filter((change) => change.entityType === 'artifact_metadata').map((change) => change.entity);
        state.systemRuns = runsResult.runs || [];
        state.inboxItems = inboxResult.items || [];
        state.latestVersion = syncResult.latestVersion || 0;
        renderMetrics();
        renderContextList();
      }

      function renderWorkspaces() {
        $('workspaceCount').textContent = state.workspaces.length;
        if (!state.workspaces.length) {
          $('workspaceList').className = 'workspace-list empty';
          $('workspaceList').textContent = '当前用户没有 active workspace。';
          return;
        }
        $('workspaceList').className = 'workspace-list';
        $('workspaceList').innerHTML = '';
        state.workspaces.forEach((workspace) => {
          const card = document.createElement('div');
          card.className = 'workspace-card' + (workspace.id === state.selectedWorkspaceId ? ' active' : '');
          card.innerHTML = '<strong>' + escapeHtml(workspace.name) + '</strong><small>' + escapeHtml(workspace.id) + '</small><br><small>owner: ' + escapeHtml(workspace.ownerUserId) + '</small>';
          card.onclick = async () => { state.selectedWorkspaceId = workspace.id; localStorage.setItem('splitspace.admin.workspaceId', workspace.id); renderWorkspaces(); await loadWorkspaceData(); };
          $('workspaceList').appendChild(card);
        });
      }

      function renderMetrics() {
        $('contextCount').textContent = state.contextItems.length;
        $('linkCount').textContent = state.taskLinks.length;
        $('artifactCount').textContent = state.artifacts.length;
        $('latestVersion').textContent = state.latestVersion;
      }

      function renderContextList() {
        const search = $('search').value.trim().toLowerCase();
        const type = $('typeFilter').value;
        const workspace = state.workspaces.find((item) => item.id === state.selectedWorkspaceId);
        $('status').textContent = workspace ? 'Workspace：' + workspace.name + ' · ' + workspace.id : '请选择一个 workspace。';
        $('contextList').innerHTML = '';
        const items = state.contextItems.filter((item) => {
          if (type && item.type !== type) return false;
          if (!search) return true;
          return formatJson(item).toLowerCase().includes(search);
        });
        const links = state.taskLinks.filter((link) => !search || formatJson(link).toLowerCase().includes(search));
        const artifacts = state.artifacts.filter((artifact) => !search || formatJson(artifact).toLowerCase().includes(search));
        const runs = state.systemRuns.filter((run) => !search || formatJson(run).toLowerCase().includes(search));
        const inboxItems = state.inboxItems.filter((item) => !search || formatJson(item).toLowerCase().includes(search));
        if (!items.length && !links.length && !artifacts.length && !runs.length && !inboxItems.length) {
          $('contextList').innerHTML = '<div class="empty">没有匹配的 ContextItem、TaskContextLink、Artifact、SystemAgentRun 或 InboxItem。</div>';
          return;
        }
        renderTaskSummary(items, links);
        items.forEach((item) => $('contextList').appendChild(renderItemCard(item, links)));
        links.forEach((link) => $('contextList').appendChild(renderLinkCard(link)));
        artifacts.forEach((artifact) => $('contextList').appendChild(renderArtifactCard(artifact)));
        runs.forEach((run) => $('contextList').appendChild(renderRunCard(run)));
        inboxItems.forEach((item) => $('contextList').appendChild(renderInboxCard(item)));
      }

      function renderTaskSummary(items, links) {
        const taskIds = new Set();
        items.forEach((item) => { if (item.sourceTaskId || item.taskId) taskIds.add(item.sourceTaskId || item.taskId); });
        links.forEach((link) => { if (link.taskId) taskIds.add(link.taskId); });
        if (!taskIds.size) return;
        const summary = document.createElement('article');
        summary.className = 'item task-summary';
        const rows = Array.from(taskIds).sort().map((taskId) => {
          const itemCount = items.filter((item) => (item.sourceTaskId || item.taskId) === taskId).length;
          const linkCount = links.filter((link) => link.taskId === taskId).length;
          return '<div><code>' + escapeHtml(taskId) + '</code><span>' + itemCount + ' ContextItem · ' + linkCount + ' Link</span></div>';
        }).join('');
        summary.innerHTML = '<div class="item-head"><div><div class="item-title">Task Context 汇总</div><div class="meta">按 sourceTaskId / taskId 聚合当前筛选结果</div></div></div><div class="task-table">' + rows + '</div>';
        $('contextList').appendChild(summary);
      }

      function renderItemCard(item, links) {
        const card = document.createElement('article');
        card.className = 'item';
        const linked = links.filter((link) => link.contextItemId === item.id);
        const artifacts = state.artifacts.filter((artifact) => artifact.contextItemId === item.id);
        const taskId = item.sourceTaskId || item.taskId || '-';
        card.innerHTML = '<div class="item-head"><div><div class="item-title">' + escapeHtml(item.summary) + '</div><div class="meta">' + escapeHtml(item.id) + '</div></div><div class="badges"><span class="badge type">' + escapeHtml(item.type) + '</span><span class="badge">v' + item.serverVersion + '</span>' + (item.deletedAt ? '<span class="badge deleted">deleted</span>' : '') + '</div></div>'
          + '<div class="meta">source: ' + escapeHtml(item.source || '-') + ' · contributionState: ' + escapeHtml(item.contributionState || '-') + ' · sourceTaskId: ' + escapeHtml(taskId) + ' · sourceId: ' + escapeHtml(item.sourceId || '-') + '</div>'
          + '<div class="meta">createdBy: ' + escapeHtml(item.createdBy) + ' · updated: ' + escapeHtml(item.updatedAt) + ' · links: ' + linked.length + ' · artifacts: ' + artifacts.length + '</div>'
          + (artifacts.length ? '<div class="artifact-actions">' + artifacts.map((artifact) => '<button type="button" data-artifact-id="' + escapeHtml(artifact.id) + '">' + escapeHtml(artifact.artifactType) + ' · ' + escapeHtml(formatBytes(artifact.byteSize)) + '</button>').join('') + '</div>' : '')
          + '<pre>' + escapeHtml(formatJson(item.payload)) + '</pre>';
        return card;
      }

      function renderLinkCard(link) {
        const card = document.createElement('article');
        card.className = 'item';
        card.innerHTML = '<div class="item-head"><div><div class="item-title">TaskContextLink</div><div class="meta">' + escapeHtml(link.id) + '</div></div><div class="badges"><span class="badge link">' + escapeHtml(link.relation) + '</span><span class="badge">v' + link.serverVersion + '</span>' + (link.deletedAt ? '<span class="badge deleted">deleted</span>' : '') + '</div></div>'
          + '<div class="meta">taskId: ' + escapeHtml(link.taskId) + ' · contextItemId: ' + escapeHtml(link.contextItemId) + ' · createdBy: ' + escapeHtml(link.createdBy) + '</div>';
        return card;
      }

      function renderArtifactCard(artifact) {
        const card = document.createElement('article');
        card.className = 'item';
        const item = state.contextItems.find((candidate) => candidate.id === artifact.contextItemId);
        card.innerHTML = '<div class="item-head"><div><div class="item-title">Shared Artifact</div><div class="meta">' + escapeHtml(artifact.id) + '</div></div><div class="badges"><span class="badge artifact">' + escapeHtml(artifact.artifactType) + '</span><span class="badge">' + escapeHtml(artifact.status) + '</span><span class="badge">v' + artifact.serverVersion + '</span></div></div>'
          + '<div class="meta">contextItemId: ' + escapeHtml(artifact.contextItemId) + (item ? ' · ' + escapeHtml(item.summary) : '') + '</div>'
          + '<div class="meta">storageKey: ' + escapeHtml(artifact.storageKey) + ' · mime: ' + escapeHtml(artifact.mimeType) + ' · size: ' + escapeHtml(formatBytes(artifact.byteSize)) + '</div>'
          + '<div class="meta">hash: ' + escapeHtml(artifact.contentHash) + '</div>'
          + '<div class="meta">uploadedBy: ' + escapeHtml(artifact.uploadedBy) + ' · uploadedAt: ' + escapeHtml(artifact.uploadedAt) + '</div>'
          + '<div class="artifact-actions"><button type="button" data-artifact-id="' + escapeHtml(artifact.id) + '">下载 / 查看内容</button></div>';
        return card;
      }

      function renderRunCard(run) {
        const card = document.createElement('article');
        card.className = 'item';
        const statusClass = run.status === 'success' ? 'link' : run.status === 'failed' ? 'deleted' : 'type';
        card.innerHTML = '<div class="item-head"><div><div class="item-title">SystemAgentRun</div><div class="meta">' + escapeHtml(run.id) + '</div></div><div class="badges"><span class="badge type">' + escapeHtml(run.kind) + '</span><span class="badge ' + statusClass + '">' + escapeHtml(run.status) + '</span>' + (run.packType ? '<span class="badge">' + escapeHtml(run.packType) + '</span>' : '') + '</div></div>'
          + '<div class="meta">inputContextItems: ' + escapeHtml((run.inputContextItemIds || []).length) + ' · inputArtifacts: ' + escapeHtml((run.inputArtifactIds || []).length) + ' · output: ' + escapeHtml(run.outputContextItemId || '-') + '</div>'
          + '<div class="meta">createdBy: ' + escapeHtml(run.createdBy) + ' · createdAt: ' + escapeHtml(run.createdAt) + ' · completedAt: ' + escapeHtml(run.completedAt || '-') + '</div>'
          + (run.error ? '<div class="error">' + escapeHtml(run.error) + '</div>' : '')
          + '<pre>' + escapeHtml(formatJson(run.result || {})) + '</pre>';
        return card;
      }

      function renderInboxCard(item) {
        const card = document.createElement('article');
        card.className = 'item';
        card.innerHTML = '<div class="item-head"><div><div class="item-title">InboxItem · ' + escapeHtml(item.title) + '</div><div class="meta">' + escapeHtml(item.id) + '</div></div><div class="badges"><span class="badge type">' + escapeHtml(item.type) + '</span><span class="badge">' + escapeHtml(item.status) + '</span><span class="badge">' + escapeHtml(item.priority) + '</span></div></div>'
          + '<div class="meta">recipient: ' + escapeHtml(item.recipientUserId) + ' · sourceContextItemId: ' + escapeHtml(item.sourceContextItemId || '-') + ' · sourceRun: ' + escapeHtml(item.sourceSystemAgentRunId || '-') + '</div>'
          + '<div>' + escapeHtml(item.body) + '</div>'
          + (item.replies && item.replies.length ? '<pre>' + escapeHtml(formatJson(item.replies)) + '</pre>' : '');
        return card;
      }

      async function createContextPack() {
        const workspaceId = requireWorkspaceId();
        setAgentStatus('正在生成 WorkspaceContextPack ...');
        const result = await api('/workspaces/' + encodeURIComponent(workspaceId) + '/system-agent/context-pack', {
          method: 'POST',
          body: JSON.stringify({ packType: $('packType').value })
        });
        setAgentStatus(result.run && result.run.status === 'success' ? 'Context Pack 已生成：' + result.contextItem.id : 'Context Pack 生成失败：' + (result.run ? result.run.error : 'unknown'));
        await loadWorkspaceData();
      }

      async function detectRisks() {
        const workspaceId = requireWorkspaceId();
        setAgentStatus('正在检测风险和待决事项 ...');
        const result = await api('/workspaces/' + encodeURIComponent(workspaceId) + '/system-agent/risks', { method: 'POST', body: JSON.stringify({}) });
        setAgentStatus('检测完成：' + ((result.contextItems || []).length) + ' ContextItem · ' + ((result.inboxItems || []).length) + ' InboxItem');
        await loadWorkspaceData();
      }

      async function askWorkspaceAgent() {
        const workspaceId = requireWorkspaceId();
        const question = $('agentQuestion').value.trim();
        if (!question) throw new Error('请先输入 Workspace QA 问题。');
        setAgentStatus('正在向 Server System Agent 提问 ...');
        const result = await api('/workspaces/' + encodeURIComponent(workspaceId) + '/system-agent/qa', {
          method: 'POST',
          body: JSON.stringify({ question })
        });
        setAgentStatus(result.run && result.run.status === 'success' ? 'QA 完成：' + (result.answer || '') : 'QA 失败：' + (result.run ? result.run.error : 'unknown'));
        await loadWorkspaceData();
      }

      function requireWorkspaceId() {
        if (!state.selectedWorkspaceId) throw new Error('请先选择一个 workspace。');
        return state.selectedWorkspaceId;
      }

      function setAgentStatus(message) {
        $('agentStatus').innerHTML = escapeHtml(message);
      }

      function formatBytes(value) {
        const bytes = Number(value) || 0;
        if (bytes < 1024) return bytes + ' B';
        if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
        return (bytes / 1024 / 1024).toFixed(1) + ' MB';
      }


      document.addEventListener('click', (event) => {
        const button = event.target instanceof HTMLElement ? event.target.closest('[data-artifact-id]') : null;
        if (!button) return;
        const artifact = state.artifacts.find((candidate) => candidate.id === button.getAttribute('data-artifact-id'));
        if (artifact) downloadArtifact(artifact).catch(setError);
      });

      async function downloadArtifact(artifact) {
        const response = await fetch('/workspaces/' + encodeURIComponent(artifact.workspaceId) + '/artifacts/' + encodeURIComponent(artifact.id) + '/content', {
          headers: state.token ? { authorization: 'Bearer ' + state.token } : {}
        });
        if (!response.ok) {
          const json = await response.json().catch(() => ({}));
          throw new Error(json.error ? json.error.message : response.statusText);
        }
        const blob = await response.blob();
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = artifact.storageKey.split('/').pop() || artifact.id;
        anchor.target = '_blank';
        anchor.click();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
      }

      $('loginBtn').onclick = () => login().catch(setError);
      $('refreshBtn').onclick = () => hydrateFromToken().catch(setError);
      $('reloadWorkspaceBtn').onclick = () => loadWorkspaceData().catch(setError);
      $('createPackBtn').onclick = () => createContextPack().catch((error) => { setAgentStatus(error.message || String(error)); setError(error); });
      $('detectRisksBtn').onclick = () => detectRisks().catch((error) => { setAgentStatus(error.message || String(error)); setError(error); });
      $('askAgentBtn').onclick = () => askWorkspaceAgent().catch((error) => { setAgentStatus(error.message || String(error)); setError(error); });
      $('reloadAgentBtn').onclick = () => loadWorkspaceData().catch((error) => { setAgentStatus(error.message || String(error)); setError(error); });
      $('search').oninput = renderContextList;
      $('typeFilter').onchange = renderContextList;
      hydrateFromToken().catch(() => renderUser());
    </script>
  </body>
</html>`;

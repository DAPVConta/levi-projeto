/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Backend proxy para o Azure DevOps.
 * Mantém o PAT no servidor (nunca chega ao navegador) e expõe GET /api/cards,
 * que devolve os work items do board do time nos estados configurados.
 */

import express from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

// .env.local tem precedência sobre .env (dotenv não sobrescreve variáveis já definidas)
dotenv.config({ path: '.env.local' });
dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const app = express();
app.use(express.json());
const PORT = process.env.PORT || 3001;

const ORG = process.env.AZURE_DEVOPS_ORG || 'sieg';
const PROJECT = process.env.AZURE_DEVOPS_PROJECT || 'Sieg';
const TEAM = process.env.AZURE_DEVOPS_TEAM || 'Time_CHARLIE';
const PAT = process.env.AZURE_DEVOPS_PAT || '';

const STATES = (process.env.AZURE_DEVOPS_STATES || 'Fazendo,Commit realizado')
  .split(',').map((s) => s.trim()).filter(Boolean);
const TYPES = (process.env.AZURE_DEVOPS_TYPES || 'Issue,Bug,Ticket')
  .split(',').map((s) => s.trim()).filter(Boolean);
// Responsável pelos cards. '@me' resolve para o dono do PAT (padrão);
// pode ser um nome de exibição ou e-mail para filtrar outra pessoa.
const ASSIGNED_TO = (process.env.AZURE_DEVOPS_ASSIGNED_TO || '@me').trim();

const API_VERSION = '7.0';
const base = `https://dev.azure.com/${encodeURIComponent(ORG)}/${encodeURIComponent(PROJECT)}`;
const teamBase = `${base}/${encodeURIComponent(TEAM)}`;
const authHeader = 'Basic ' + Buffer.from(':' + PAT).toString('base64');

// Escapa aspas simples para uso seguro dentro de literais de string do WIQL
const sql = (value) => String(value).replace(/'/g, "''");

async function adoFetch(url, options = {}) {
  const res = await fetch(url, {
    ...options,
    headers: {
      Authorization: authHeader,
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`Azure DevOps respondeu ${res.status}: ${text.slice(0, 300)}`);
  }
  return text ? JSON.parse(text) : null;
}

app.get('/api/cards', async (req, res) => {
  if (!PAT) {
    return res.status(500).json({
      error: 'PAT não configurado. Defina AZURE_DEVOPS_PAT no arquivo .env.local.',
    });
  }

  try {
    // 1) Descobre as áreas do time para restringir a consulta ao board dele
    let areaFilter = '';
    try {
      const tf = await adoFetch(
        `${teamBase}/_apis/work/teamsettings/teamfieldvalues?api-version=${API_VERSION}`,
      );
      const ref = tf?.field?.referenceName || 'System.AreaPath';
      const clauses = (tf?.values || []).map((v) =>
        v.includeChildren
          ? `[${ref}] UNDER '${sql(v.value)}'`
          : `[${ref}] = '${sql(v.value)}'`,
      );
      if (clauses.length) areaFilter = ` AND (${clauses.join(' OR ')})`;
    } catch (e) {
      console.warn('Não foi possível obter as áreas do time; seguindo sem filtro de área:', e.message);
    }

    // 2) WIQL: ids dos work items nos estados/tipos desejados, atribuídos ao responsável
    const statesClause = STATES.map((s) => `'${sql(s)}'`).join(', ');
    const typesClause = TYPES.map((t) => `'${sql(t)}'`).join(', ');
    // '@me' é uma macro do WIQL e não pode ser colocada entre aspas
    const assignedClause =
      ASSIGNED_TO === '@me'
        ? ` AND [System.AssignedTo] = @me`
        : ` AND [System.AssignedTo] = '${sql(ASSIGNED_TO)}'`;
    const query =
      `SELECT [System.Id] FROM WorkItems ` +
      `WHERE [System.TeamProject] = '${sql(PROJECT)}' ` +
      `AND [System.State] IN (${statesClause}) ` +
      `AND [System.WorkItemType] IN (${typesClause})` +
      `${assignedClause}${areaFilter} ` +
      `ORDER BY [System.ChangedDate] DESC`;

    const wiql = await adoFetch(`${base}/_apis/wit/wiql?api-version=${API_VERSION}`, {
      method: 'POST',
      body: JSON.stringify({ query }),
    });

    const ids = (wiql?.workItems || []).map((w) => w.id);
    if (!ids.length) return res.json([]);

    // 3) Detalhes (limite de 200 ids por chamada da API)
    const batch = ids.slice(0, 200).join(',');
    const detail = await adoFetch(
      `${base}/_apis/wit/workitems?ids=${batch}` +
        `&fields=System.Id,System.Title,System.State,System.WorkItemType&api-version=${API_VERSION}`,
    );

    const byId = new Map((detail?.value || []).map((wi) => [wi.id, wi]));
    const cards = ids
      .map((id) => byId.get(id))
      .filter(Boolean)
      .map((wi) => ({
        id: wi.id,
        title: wi.fields['System.Title'],
        state: wi.fields['System.State'],
        type: wi.fields['System.WorkItemType'],
      }));

    res.json(cards);
  } catch (e) {
    console.error('Erro ao consultar o Azure DevOps:', e.message);
    res.status(502).json({ error: e.message });
  }
});

// Campo de horas trabalhadas da task no Azure DevOps
const COMPLETED_WORK_FIELD = 'Microsoft.VSTS.Scheduling.CompletedWork';

// Normaliza texto para comparação (remove acentos, deixa maiúsculo)
const normalize = (s) =>
  String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();

// Busca as tasks filhas (relação hierárquica) de um work item
async function fetchChildTasks(cardId) {
  const wi = await adoFetch(
    `${base}/_apis/wit/workitems/${encodeURIComponent(cardId)}?$expand=relations&api-version=${API_VERSION}`,
  );
  const title = wi?.fields?.['System.Title'] || '';
  const childIds = (wi?.relations || [])
    .filter((r) => r.rel === 'System.LinkTypes.Hierarchy-Forward')
    .map((r) => Number(String(r.url).split('/').pop()))
    .filter((n) => Number.isFinite(n));
  if (!childIds.length) return { title, tasks: [] };
  const det = await adoFetch(
    `${base}/_apis/wit/workitems?ids=${childIds.slice(0, 200).join(',')}` +
      `&fields=System.Id,System.Title,System.WorkItemType&api-version=${API_VERSION}`,
  );
  const tasks = (det?.value || []).map((c) => ({
    id: c.id,
    title: c.fields['System.Title'] || '',
    type: c.fields['System.WorkItemType'],
  }));
  return { title, tasks };
}

// Exporta as horas de cada cronômetro para a task correspondente do card
app.post('/api/export', async (req, res) => {
  if (!PAT) {
    return res.status(500).json({
      error: 'PAT não configurado. Defina AZURE_DEVOPS_PAT no arquivo .env.local.',
    });
  }

  const { cardId, hoursByTag } = req.body || {};
  if (!cardId || !hoursByTag || typeof hoursByTag !== 'object') {
    return res.status(400).json({ error: 'Requisição inválida: informe cardId e hoursByTag.' });
  }

  try {
    const { title, tasks } = await fetchChildTasks(cardId);
    const results = [];

    for (const [tag, hoursRaw] of Object.entries(hoursByTag)) {
      const hours = Number(hoursRaw);
      if (!Number.isFinite(hours)) continue;

      // Casa a tag (ex.: "[BACK-END]") com o título da task filha
      const needle = `[${normalize(tag)}]`;
      const task = tasks.find((t) => normalize(t.title).includes(needle));

      if (!task) {
        results.push({ tag, hours, status: 'task_not_found' });
        continue;
      }

      try {
        await adoFetch(`${base}/_apis/wit/workitems/${task.id}?api-version=${API_VERSION}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json-patch+json' },
          body: JSON.stringify([
            { op: 'add', path: `/fields/${COMPLETED_WORK_FIELD}`, value: hours },
          ]),
        });
        results.push({ tag, hours, status: 'updated', taskId: task.id, taskTitle: task.title });
      } catch (e) {
        results.push({ tag, hours, status: 'error', taskId: task.id, message: e.message });
      }
    }

    res.json({ card: { id: Number(cardId), title }, results });
  } catch (e) {
    console.error('Erro ao exportar para o Azure DevOps:', e.message);
    res.status(502).json({ error: e.message });
  }
});

// Serve o build de produção (dist) quando existir
const distPath = path.join(__dirname, 'dist');
if (fs.existsSync(distPath)) {
  app.use(express.static(distPath));
  app.get('*', (req, res) => {
    if (req.path.startsWith('/api')) return res.status(404).json({ error: 'Rota não encontrada' });
    res.sendFile(path.join(distPath, 'index.html'));
  });
}

app.listen(PORT, () => {
  console.log(`Sieg Effort — servidor rodando em http://localhost:${PORT}`);
  if (!PAT) {
    console.warn('Aviso: AZURE_DEVOPS_PAT não definido. O dropdown de cards ficará indisponível até você configurá-lo em .env.local.');
  }
});

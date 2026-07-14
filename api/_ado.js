/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Lógica compartilhada de acesso ao Azure DevOps, usada pelas serverless
 * functions da Vercel (api/cards.js e api/export.js). Mantém o PAT no servidor;
 * ele nunca chega ao navegador. Arquivos prefixados com "_" não viram rotas.
 */

export const ORG = process.env.AZURE_DEVOPS_ORG || 'sieg';
export const PROJECT = process.env.AZURE_DEVOPS_PROJECT || 'Sieg';
export const TEAM = process.env.AZURE_DEVOPS_TEAM || 'Time_CHARLIE';
// PAT do Azure DevOps. Aceita AZURE_DEVOPS_PAT (padrão do .env.example) ou
// api_azure (nome usado nas env vars da Vercel).
export const PAT = process.env.AZURE_DEVOPS_PAT || process.env.api_azure || '';

export const STATES = (process.env.AZURE_DEVOPS_STATES || 'Fazendo,Commit realizado')
  .split(',').map((s) => s.trim()).filter(Boolean);
export const TYPES = (process.env.AZURE_DEVOPS_TYPES || 'Issue,Bug,Ticket')
  .split(',').map((s) => s.trim()).filter(Boolean);
// Responsável pelos cards. '@me' resolve para o dono do PAT (padrão);
// pode ser um nome de exibição ou e-mail para filtrar outra pessoa.
export const ASSIGNED_TO = (process.env.AZURE_DEVOPS_ASSIGNED_TO || '@me').trim();

export const API_VERSION = '7.0';
export const base = `https://dev.azure.com/${encodeURIComponent(ORG)}/${encodeURIComponent(PROJECT)}`;
export const teamBase = `${base}/${encodeURIComponent(TEAM)}`;
const authHeader = 'Basic ' + Buffer.from(':' + PAT).toString('base64');

// Escapa aspas simples para uso seguro dentro de literais de string do WIQL
export const sql = (value) => String(value).replace(/'/g, "''");

// Normaliza texto para comparação (remove acentos, deixa maiúsculo)
export const normalize = (s) =>
  String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();

export async function adoFetch(url, options = {}) {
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

// Campo de horas trabalhadas da task no Azure DevOps
export const COMPLETED_WORK_FIELD = 'Microsoft.VSTS.Scheduling.CompletedWork';

// Busca as tasks filhas (relação hierárquica) de um work item
export async function fetchChildTasks(cardId) {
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

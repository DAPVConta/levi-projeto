/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Serverless function da Vercel: POST /api/export
 * Exporta as horas de cada cronômetro para a task correspondente do card.
 */

import {
  adoFetch, normalize, fetchChildTasks, PAT,
  API_VERSION, base, COMPLETED_WORK_FIELD,
} from './_ado.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Método não permitido' });
  }

  if (!PAT) {
    return res.status(500).json({
      error: 'PAT não configurado. Defina AZURE_DEVOPS_PAT nas variáveis de ambiente.',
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
}

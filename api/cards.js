/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Serverless function da Vercel: GET /api/cards
 * Devolve os work items do board do time nos estados/tipos configurados,
 * atribuídos ao responsável.
 */

import {
  adoFetch, sql, PAT, PROJECT, STATES, TYPES, ASSIGNED_TO,
  API_VERSION, base, teamBase,
} from './_ado.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Método não permitido' });
  }

  if (!PAT) {
    return res.status(500).json({
      error: 'PAT não configurado. Defina AZURE_DEVOPS_PAT nas variáveis de ambiente.',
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
}

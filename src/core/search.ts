// Deterministic offline search over a guide manifest, in the person's own words.
//
// No model, no network, and queries are never stored.

import { resolveText, type GuideManifest } from './manifest';

export type SearchResultKind = 'topic' | 'tour' | 'checklist' | 'panel_task';

const KIND_ORDER: Record<SearchResultKind, number> = {
  topic: 0,
  tour: 1,
  checklist: 2,
  panel_task: 3,
};

/** One ranked search result. */
export interface SearchHit {
  kind: SearchResultKind;
  id: string;
  title: string;
  snippet: string;
  score: number;
  tourId?: string;
  anchorId?: string;
  actionId?: string;
  panelId?: string;
}

/** Ranked results, also grouped by kind. */
export interface SearchResults {
  hits: SearchHit[];
  topicIds: string[];
  tourIds: string[];
  checklistIds: string[];
  panelTaskHits: SearchHit[];
}

const EMPTY: SearchResults = {
  hits: [],
  topicIds: [],
  tourIds: [],
  checklistIds: [],
  panelTaskHits: [],
};

/**
 * Searches `terms`, titles, questions, answers, descriptions, summaries and
 * panel task labels. A match in `terms` ranks highest. Items for the active
 * role get a small boost; answers for everyone are never hidden.
 */
export function searchManifest(
  manifest: GuideManifest,
  query: string,
  locale: string,
  activeRoleId?: string,
): SearchResults {
  const queryLower = query.trim().toLowerCase();
  const tokens = tokenize(queryLower);
  if (tokens.length === 0) return { ...EMPTY };

  const hits: SearchHit[] = [];

  for (const topic of manifest.topics) {
    const question = resolveText(topic.question, locale);
    const answer = resolveText(topic.answer, locale);
    const score = scoreEntry(queryLower, tokens, topic.terms, [question], [answer]);
    if (score > 0) {
      hits.push({
        kind: 'topic',
        id: topic.id,
        title: question,
        snippet: answer,
        score: score + roleBoost(topic.role_ids, activeRoleId),
        tourId: topic.tour_id,
        anchorId: topic.anchor_id,
        actionId: topic.action_id,
        panelId: topic.panel_ids[0],
      });
    }
  }

  for (const tour of manifest.tours) {
    const title = resolveText(tour.title, locale);
    const description = resolveText(tour.description, locale);
    const stepTerms: string[] = [];
    const stepTexts: string[] = [description];
    for (const step of tour.steps) {
      stepTerms.push(...step.terms);
      stepTexts.push(resolveText(step.title, locale), resolveText(step.body, locale));
    }
    const score = scoreEntry(queryLower, tokens, stepTerms, [title], stepTexts);
    if (score > 0) {
      hits.push({
        kind: 'tour',
        id: tour.id,
        title,
        snippet: description,
        score: score + roleBoost(tour.role_ids, activeRoleId),
        tourId: tour.id,
        anchorId: tour.steps[0]?.anchor_id,
        panelId: tour.steps[0]?.panel_id,
      });
    }
  }

  for (const item of manifest.checklist) {
    const title = resolveText(item.title, locale);
    const summary = resolveText(item.summary, locale);
    const score = scoreEntry(queryLower, tokens, [], [title], [summary]);
    if (score > 0) {
      hits.push({
        kind: 'checklist',
        id: item.id,
        title,
        snippet: summary,
        score: score + roleBoost(item.role_ids, activeRoleId),
        tourId: item.tour_id,
        actionId: item.action_id,
        panelId: item.panel_id,
      });
    }
  }

  for (const panel of manifest.panels) {
    const panelTitle = resolveText(panel.title, locale);
    const panelPurpose = resolveText(panel.purpose, locale);
    panel.common_tasks.forEach((task, index) => {
      const label = resolveText(task.label, locale);
      const score = scoreEntry(queryLower, tokens, task.terms, [label], [panelTitle, panelPurpose]);
      if (score > 0) {
        hits.push({
          kind: 'panel_task',
          id: `${panel.id}:${index}`,
          title: label,
          snippet: `${panelTitle}: ${panelPurpose}`,
          score,
          tourId: task.tour_id,
          anchorId: task.anchor_id,
          actionId: task.action_id,
          panelId: panel.id,
        });
      }
    });
  }

  hits.sort(
    (a, b) =>
      b.score - a.score ||
      KIND_ORDER[a.kind] - KIND_ORDER[b.kind] ||
      (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );

  return {
    hits,
    topicIds: hits.filter((h) => h.kind === 'topic').map((h) => h.id),
    tourIds: hits.filter((h) => h.kind === 'tour').map((h) => h.id),
    checklistIds: hits.filter((h) => h.kind === 'checklist').map((h) => h.id),
    panelTaskHits: hits.filter((h) => h.kind === 'panel_task'),
  };
}

/** Whether an item limited to `roleIds` shows for the active role. */
export function matchesRole(
  roleIds: readonly string[],
  activeRoleId: string | undefined,
  showEverything: boolean,
): boolean {
  if (showEverything || roleIds.length === 0) return true;
  if (!activeRoleId) return true;
  return roleIds.includes(activeRoleId);
}

function roleBoost(roleIds: readonly string[], activeRoleId: string | undefined): number {
  return activeRoleId && roleIds.includes(activeRoleId) ? 10 : 0;
}

function tokenize(text: string): string[] {
  const seen = new Set<string>();
  for (const raw of text.split(/[^\p{L}\p{N}]+/u)) {
    const lower = raw.toLowerCase();
    if (lower !== '') seen.add(lower);
  }
  return [...seen];
}

function scoreEntry(
  queryLower: string,
  tokens: readonly string[],
  terms: readonly string[],
  titles: readonly string[],
  bodies: readonly string[],
): number {
  const lowerTerms = terms.map((t) => t.trim().toLowerCase());
  const lowerTitles = titles.map((t) => t.toLowerCase());
  const lowerBodies = bodies.map((b) => b.toLowerCase());

  let score = 0;

  // Whole-phrase matches.
  if (lowerTerms.some((t) => t === queryLower)) score += 120;
  else if (lowerTerms.some((t) => t.includes(queryLower))) score += 80;
  if (lowerTitles.some((t) => t.includes(queryLower))) score += 45;
  if (lowerBodies.some((b) => b.includes(queryLower))) score += 15;

  const termTokens = lowerTerms.flatMap(tokenize);
  const titleTokens = lowerTitles.flatMap(tokenize);
  const bodyTokens = lowerBodies.flatMap(tokenize);

  let matched = 0;
  for (const q of tokens) {
    let tokenScore = 0;
    if (termTokens.includes(q)) tokenScore += 60;
    else if (termTokens.some((t) => t.startsWith(q))) tokenScore += 30;

    if (titleTokens.includes(q)) tokenScore += 25;
    else if (titleTokens.some((t) => t.startsWith(q))) tokenScore += 12;

    if (bodyTokens.includes(q)) tokenScore += 8;
    else if (bodyTokens.some((b) => b.startsWith(q))) tokenScore += 4;

    if (tokenScore > 0) {
      matched += 1;
      score += tokenScore;
    }
  }

  if (tokens.length > 1 && matched === tokens.length) score += 50;
  return score;
}

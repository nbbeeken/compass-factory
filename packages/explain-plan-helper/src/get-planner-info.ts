import {
  isAggregationExplain,
  isShardedAggregationExplain,
  isShardedFindExplain,
  getStageCursorKey,
} from 'mongodb-explain-compat';

import { getPipelineStages } from './utils';
import type { ExplainDocument, QueryPlanner, Stage } from './index';

type PlannerInfo = Pick<QueryPlanner, 'namespace' | 'parsedQuery'> & {
  winningPlan: Stage;
};

export const getPlannerInfo = (explain: ExplainDocument): PlannerInfo => {
  const queryPlanner = isAggregationExplain(explain)
    ? _getAggregationPlanner(explain)
    : _getFindPlanner(explain);
  return {
    namespace: queryPlanner.namespace,
    parsedQuery: queryPlanner.parsedQuery,
    winningPlan: queryPlanner.winningPlan,
  };
};
const _getAggregationPlanner = (explain: ExplainDocument): QueryPlanner => {
  return isShardedAggregationExplain(explain)
    ? _getShardedAggregationPlanner(explain)
    : _getUnshardedAggregationPlanner(explain);
};
const _getUnshardedAggregationPlanner = (
  explain: ExplainDocument
): QueryPlanner => {
  const [firstStage] = getPipelineStages(explain);
  const cursorKey = getStageCursorKey(firstStage);
  if (!cursorKey) {
    throw new Error('Can not find a cursor stage.');
  }
  return _getUnshardedFindPlanner(firstStage[cursorKey] as ExplainDocument);
};
const _getShardedAggregationPlanner = (
  explain: ExplainDocument
): QueryPlanner => {
  // Sharded aggregation explain output keys shards by shard name.
  const shards = explain.shards as Record<string, ExplainDocument>;
  const firstShard = Object.values(shards)[0];
  if (firstShard.stages) {
    return _getUnshardedAggregationPlanner(firstShard);
  }
  return _getUnshardedFindPlanner(firstShard);
};
const _getFindPlanner = (explain: ExplainDocument): QueryPlanner => {
  return isShardedFindExplain(explain)
    ? _getShardedFindPlanner(explain)
    : _getUnshardedFindPlanner(explain);
};
const _getUnshardedFindPlanner = (explain: ExplainDocument): QueryPlanner => {
  return assertQueryPlanner(explain.queryPlanner);
};
const _getShardedFindPlanner = (explain: ExplainDocument): QueryPlanner => {
  // Each shard entry of a sharded find winning plan carries its own query
  // planner fields (namespace, parsedQuery, winningPlan).
  return assertQueryPlanner(explain.queryPlanner?.winningPlan.shards?.[0]);
};
// Only presence is checked: the fields inside come from the server's explain
// output format and are trusted as such.
function assertQueryPlanner(value: unknown): QueryPlanner {
  if (typeof value !== 'object' || value === null) {
    throw new Error('Explain output is missing queryPlanner information.');
  }
  return value as QueryPlanner;
}

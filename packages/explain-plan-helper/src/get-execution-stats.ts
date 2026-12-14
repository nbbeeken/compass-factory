import {
  isAggregationExplain,
  isShardedAggregationExplain,
  getStageCursorKey,
} from 'mongodb-explain-compat';

import { getPipelineStages } from './utils';
import type { Stage, IndexInformation, ExplainDocument } from './index';

export type ExecutionStats = Partial<{
  executionSuccess: boolean;
  nReturned: number;
  executionTimeMillis: number;
  totalKeysExamined: number;
  totalDocsExamined: number;
  executionStages: Stage;
  allPlansExecution: unknown[];
  stageIndexes: IndexInformation[];
}>;

export const getExecutionStats = (
  explain: ExplainDocument
): ExecutionStats | undefined => {
  const executionStats = isAggregationExplain(explain)
    ? _getAggregationStats(explain)
    : _getFindStats(explain);
  return executionStats;
};
const _getAggregationStats = (explain: ExplainDocument): ExecutionStats => {
  return isShardedAggregationExplain(explain)
    ? _getShardedAggregationStats(explain)
    : _getUnshardedAggregationStats(explain);
};
const _getUnshardedAggregationStats = (
  explain: ExplainDocument
): ExecutionStats => {
  const stages = getPipelineStages(explain);
  const firstStage = stages[0];
  const cursorKey = getStageCursorKey(firstStage);
  if (!cursorKey) {
    throw new Error('Can not find a cursor stage.');
  }

  const lastStage = stages[stages.length - 1];

  const stats = _getFindStats(firstStage[cursorKey] as ExplainDocument) ?? {};
  stats.nReturned = lastStage.nReturned;
  stats.stageIndexes = getIndexesFromStages(stages);
  stats.executionTimeMillis = getAggregationExecutionTime(stats, stages);
  return stats;
};
const _getShardedAggregationStats = (
  explain: ExplainDocument
): ExecutionStats => {
  const shardStats = [];
  let stageIndexes: IndexInformation[] = [];
  // Unlike in execution stages, sharded aggregation explain output keys
  // shards by shard name.
  const shards = explain.shards as Record<string, ExplainDocument>;
  for (const [shardName, shard] of Object.entries(shards)) {
    const stats = shard.stages
      ? _getUnshardedAggregationStats(shard)
      : _getFindStats(shard);

    shardStats.push({
      shardName,
      ...stats,
    });
    stageIndexes = stageIndexes.concat(
      getIndexesFromStages(shard.stages ?? [], shardName)
    );
  }

  const nReturned = sumArrayProp(shardStats, 'nReturned');
  const executionTimeMillis = sumArrayProp(shardStats, 'executionTimeMillis');
  const totalKeysExamined = sumArrayProp(shardStats, 'totalKeysExamined');
  const totalDocsExamined = sumArrayProp(shardStats, 'totalDocsExamined');
  const response = {
    nReturned,
    executionTimeMillis,
    totalKeysExamined,
    totalDocsExamined,
    allPlansExecution: [],
    executionSuccess: true,
    stageIndexes,
    executionStages: {
      stage: shardStats.length === 1 ? 'SINGLE_SHARD' : 'SHARD_MERGE',
      nReturned,
      executionTimeMillis,
      totalKeysExamined,
      totalDocsExamined,
      shards: shardStats,
    },
  } as unknown as ExecutionStats;

  return response;
};
const _getFindStats = (
  explain: ExplainDocument
): ExecutionStats | undefined => {
  return explain.executionStats;
};

function sumArrayProp<T>(arr: T[], prop: keyof T): number {
  return arr.reduce((acc, x) => acc + Number(x[prop] ?? 0), 0);
}

/**
 *
 * @param stages List of all stages in the explain plan
 * @param shard Shard name
 * @returns Indexes used in the stages
 */
function getIndexesFromStages(
  stages: ExplainDocument[],
  shard?: string
): IndexInformation[] {
  return stages
    .flatMap((x) => x?.indexesUsed ?? [])
    .map((index: string) => ({ index, shard: shard ?? null, fields: {} }));
}

function getAggregationExecutionTime(
  stats: ExecutionStats,
  stages: ExplainDocument[]
): number {
  return (
    // Aggregation execution time is either accessible as part of stats, or as
    // the estimated time of the last stage as execution time for stages is
    // accumulated: every next stage includes the time for the previous stages
    stats.executionTimeMillis ??
    stages[stages.length - 1]?.executionTimeMillisEstimate ??
    0
  );
}

import { getBsonType } from '@mongodb-js/hadron-type-checker';

import type { Decimal128, Double, Int32, Long, ObjectId } from 'bson';

export const bsonEqual = (
  value: unknown,
  other: unknown
): boolean | undefined => {
  const bsontype = getBsonType(value);
  const otherBsontype = getBsonType(other);

  if (!bsontype || typeof bsontype !== 'string') {
    return undefined;
  }

  if (!otherBsontype || typeof otherBsontype !== 'string') {
    return undefined;
  }

  if (bsontype === 'ObjectId') {
    return (value as ObjectId).equals(other as ObjectId);
  }

  if (['Decimal128', 'Long'].includes(bsontype)) {
    return (
      (value as Decimal128 | Long).toString() ===
      (other as Decimal128 | Long).toString()
    );
  }

  if (['Int32', 'Double'].includes(bsontype)) {
    return (value as Int32 | Double).value === (other as Int32 | Double).value;
  }

  // for all others, use native comparisons
  return undefined;
};

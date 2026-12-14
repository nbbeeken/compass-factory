import { EJSON } from 'bson';

import { getBsonType } from '@mongodb-js/hadron-type-checker';
import { getValueShape } from './shape-utils';

export function stringifyBSON(value: unknown): string {
  const formattable = value as
    { inspect?: () => string; toISOString?: () => string } | null | undefined;
  if (formattable?.inspect) {
    return formattable.inspect();
  }
  if (formattable?.toISOString) {
    try {
      return formattable.toISOString();
    } catch {
      return String(value);
    }
  }
  return EJSON.stringify(value);
}

export function unBSON(value: unknown): unknown {
  const shape = getValueShape(value);
  if (shape === 'array') {
    return (value as unknown[]).map(unBSON);
  } else if (shape === 'object') {
    const mapped: Record<string, unknown> = Object.create(null);
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      mapped[k] = unBSON(v);
    }
    return mapped;
  } else if (getBsonType(value)) {
    return stringifyBSON(value);
  } else if (Object.prototype.toString.call(value) === '[object RegExp]') {
    // make sure these match when diffing
    return (value as RegExp).toString();
  } else if (Object.prototype.toString.call(value) === '[object Date]') {
    // make sure dates are consistently strings when diffing
    try {
      return (value as Date).toISOString();
    } catch {
      return String(value);
    }
  } else {
    return value;
  }
}

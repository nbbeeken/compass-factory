import {
  curryRight,
  every,
  forOwn,
  isEqualWith,
  isPlainObject,
  map,
  some,
  uniq,
} from 'lodash';
import { Decimal128, Double, Int32, Long, ObjectId } from 'bson';

import { bsonEqual } from './bson-equal';

type Comparable = {
  // MongoDB comparison operators only match values of the same type bracket:
  // https://www.mongodb.com/docs/manual/reference/bson-type-comparison-order/
  bracket: 'number' | 'date' | 'objectId';
  value: number | bigint;
};

/**
 * Converts a range value or bound to a primitive with the same ordering, so
 * that relational operators compare values instead of their string forms.
 * Returns undefined for values without a numeric order.
 */
function toComparable(value: unknown): Comparable | undefined {
  if (typeof value === 'number') {
    return { bracket: 'number', value };
  }
  if (value instanceof Date) {
    return { bracket: 'date', value: value.getTime() };
  }
  if (value instanceof Int32 || value instanceof Double) {
    return { bracket: 'number', value: value.valueOf() };
  }
  if (value instanceof Long) {
    return { bracket: 'number', value: value.toBigInt() };
  }
  if (value instanceof Decimal128) {
    // Decimal128 has no numeric accessor, its string form is a valid JS number
    return { bracket: 'number', value: Number(value.toString()) };
  }
  if (value instanceof ObjectId) {
    // ObjectIds sort by their bytes, starting with the creation timestamp
    return { bracket: 'objectId', value: BigInt(`0x${value.toHexString()}`) };
  }
  return undefined;
}

/**
 * Returns the sign of a - b, or undefined when MongoDB would not match the
 * pair with a comparison operator (different type brackets, NaN, or a type
 * that has no order here, like strings).
 */
function compare(a: unknown, b: unknown): number | undefined {
  const x = toComparable(a);
  const y = toComparable(b);
  if (
    !x ||
    !y ||
    x.bracket !== y.bracket ||
    Number.isNaN(x.value) ||
    Number.isNaN(y.value)
  ) {
    return undefined;
  }
  if (x.value < y.value) {
    return -1;
  }
  return x.value > y.value ? 1 : 0;
}

function satisfies(
  a: unknown,
  b: unknown,
  test: (sign: number) => boolean
): boolean {
  const sign = compare(a, b);
  return sign !== undefined && test(sign);
}

function isOperatorObject(value: unknown): value is Record<string, unknown> {
  return isPlainObject(value);
}

/**
 * returns whether a value is fully or partially covered by a range,
 * specified with $gt(e)/$lt(e). Ranges can be open ended on either side,
 * and can also be single equality queries, e.g. {"field": 16}.
 *
 * @examples
 * inValueRange(15, {value: 15, dx: 0})                    => 'yes'
 * inValueRange({$gte: 15, $lt: 30}, {value: 20, dx: 5})   => 'yes'
 * inValueRange({$gte: 15, $lt: 30}, {value: 15, dx: 5})   => 'yes'
 * inValueRange(15, {value: 15, dx: 1})                    => 'partial'
 * inValueRange({$gt: 15, $lt: 30}, {value: 15, dx: 5})    => 'partial'
 * inValueRange({$gte: 15, $lt: 30}, {value: 20, dx: 20})  => 'partial'
 * inValueRange({$gte: 15, $lt: 30}, {value: 10, dx: 10})  => 'partial'
 * inValueRange({$gte: 15, $lt: 30}, {value: 10, dx: 5})   => 'partial'
 * inValueRange({$gt: 15, $lt: 30}, {value: 10, dx: 5})    => 'no'
 * inValueRange({$gte: 15, $lt: 30}, {value: 10, dx: 4})   => 'no'
 *
 * @param  {Object|number} field   the field value (range or number)
 * @param  {Object} d              object with a `value` and `dx` field if
 *                                 the value represents a binned range itself
 * @return {String}                'yes', 'partial', 'no'
 */
export const inValueRange = (
  field: unknown,
  d: { value: unknown; dx?: number; bson?: unknown }
) => {
  const compOperators: Readonly<
    Record<string, (a: unknown, b: unknown) => boolean>
  > = {
    $gte: function (a, b) {
      return satisfies(a, b, (sign) => sign >= 0);
    },
    $gt: function (a, b) {
      return satisfies(a, b, (sign) => sign > 0);
    },
    $lte: function (a, b) {
      return satisfies(a, b, (sign) => sign <= 0);
    },
    $lt: function (a, b) {
      return satisfies(a, b, (sign) => sign < 0);
    },
    $exists: function (a, b) {
      return Boolean(a || b);
    },
    $eq: function (a, b) {
      return a === b;
    },
  };

  const conditions: ((bound: unknown) => boolean)[] = [];
  const edgeCase: unknown[] = [];

  if (!isOperatorObject(field)) {
    // add an equality condition
    conditions.push(function (a) {
      return isEqualWith(a, field, bsonEqual);
    });
    edgeCase.push(field);
  } else {
    forOwn(field, function (value, key) {
      const comparator = compOperators[key];
      if (comparator) {
        // add comparison condition(s), right-curried with the value of the query
        conditions.push(curryRight(comparator)(value));
        // $exists takes a boolean, not a value that can bound a range
        if (key !== '$exists') {
          edgeCase.push(value);
        }
      }
    });
  }
  const dx = d.dx ?? null;

  // extract bound(s): if a dx value is set, create a 2-element array of
  // upper and lower bound. otherwise create a single value array of the
  // original bson type (if available) or the extracted value.
  let bounds: unknown[];
  const lower = dx ? toComparable(d.value) : undefined;
  if (dx && (lower?.bracket === 'number' || lower?.bracket === 'date')) {
    const { bracket } = lower;
    const start = Number(lower.value);
    bounds = uniq([start, start + dx]).map((bound) =>
      bracket === 'date' ? new Date(bound) : bound
    );
  } else {
    bounds = [d.bson || d.value];
  }

  /*
   * Logic to determine if the query covers the value (or value range)
   *
   * if all bounds pass all conditions, the value is fully covered in the range (yes)
   * if one of two bounds passes all conditions, the value is partially covered (partial)
   * if none of the bounds pass all conditions, the value is not covered (no)
   *
   * Since the upper bound of a bar represents the exclusive bound
   * (i.e. lower <= x < upper) we need to use a little hack to adjust for
   * the math. This means that if someone adjusts the query bound manually by
   * less than 1 millionth of the value, one of the bars may appear half
   * selected instead of not/fully selected. The error is purely visual.
   */
  const results = map(bounds, function (bound, i) {
    // adjust the upper bound slightly as it represents an exclusive bound
    // getting this perfectly right would require a lot more code to check for
    // all 4 edge cases.
    if (i > 0 && typeof bound === 'number') {
      bound -= 0.00001 * Math.abs(bound) + 0.00001;
    } else if (i > 0 && bound instanceof Date) {
      const time = bound.getTime();
      bound = new Date(time - (0.00001 * Math.abs(time) + 0.00001));
    }
    return every(
      map(conditions, function (cond) {
        return cond(bound);
      })
    );
  });

  if (every(results)) {
    return 'yes';
  }
  if (some(results)) {
    return 'partial';
  }
  // check for edge case where range wraps around query on both ends
  if (
    edgeCase.length > 0 &&
    every(edgeCase, function (val) {
      return (
        satisfies(val, bounds[0], (sign) => sign > 0) &&
        satisfies(val, bounds[bounds.length - 1], (sign) => sign < 0)
      );
    })
  ) {
    return 'partial';
  }
  return 'no';
};
